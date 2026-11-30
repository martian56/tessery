#!/bin/sh
set -eu
cd /work

plan="deploy/$TESSERY_ENV/plan.json"
if [ ! -f "$plan" ]; then
  echo "This checkpoint has no deploy plan for $TESSERY_ENV. Create a new checkpoint and try again."
  exit 2
fi
kind=$(jq -r .target.kind "$plan")
project=$(jq -r .project "$plan")
stack=$(printf '%s-%s' "$project" "$TESSERY_ENV" | tr 'A-Z.' 'a-z-')
secrets=/work/.tessery/secrets.env
compose_env=/work/.tessery/compose.env
export BUILDKIT_PROGRESS=plain

step() { echo "::step::$*"; }

build() {
  prefix=$1
  jq -r '.builds[] | "\(.name) \(.context)"' "$plan" | while read -r name ctx; do
    step "Building $name"
    docker build -t "$prefix$name:$TESSERY_TAG" "$ctx"
    if [ "${2:-}" = push ]; then
      step "Pushing $name"
      docker push "$prefix$name:$TESSERY_TAG"
    fi
  done
}

prune_images() {
  prefix=$1
  jq -r '.builds[].name' "$plan" | while read -r name; do
    docker images "$prefix$name" --format '{{.CreatedAt}}|{{.Tag}}' | sort -r | tail -n +4 | cut -d'|' -f2 | while read -r tag; do
      docker rmi "$prefix$name:$tag" >/dev/null 2>&1 || true
    done
  done
}

check_http() {
  network=$1
  checks=$(jq -r '.checks[]? | "\(.name) \(.port) \(.path)"' "$plan")
  [ -n "$checks" ] || return 0
  me=$(hostname)
  docker network connect "$network" "$me" >/dev/null 2>&1 || true
  echo "$checks" | while read -r name port path; do
    step "Checking $name"
    i=0
    until curl -fsS -o /dev/null --max-time 3 "http://$name:$port$path"; do
      i=$((i + 1))
      if [ "$i" -ge 60 ]; then
        echo "$name did not answer http://$name:$port$path after 2 minutes. Its last log lines:"
        docker compose -p "$stack" logs --tail 40 "$name" || true
        exit 1
      fi
      sleep 2
    done
    echo "$name is healthy"
  done
  docker network disconnect "$network" "$me" >/dev/null 2>&1 || true
}

routed() {
  jq -e '[.endpoints[]? | select(.url | startswith("https://"))] | length > 0' "$plan" >/dev/null
}

ensure_proxy() {
  routed || return 0
  docker network inspect tessery-proxy >/dev/null 2>&1 || docker network create tessery-proxy >/dev/null
  if [ -n "$(docker ps -q --filter label=tessery.proxy)" ]; then
    return 0
  fi
  step "Starting the HTTPS proxy"
  docker rm tessery-proxy >/dev/null 2>&1 || true
  if ! docker run -d --name tessery-proxy --label tessery.proxy=true --restart unless-stopped \
    --network tessery-proxy -p 80:80 -p 443:443 -p 443:443/udp \
    -e CADDY_INGRESS_NETWORKS=tessery-proxy \
    -v /var/run/docker.sock:/var/run/docker.sock:ro -v tessery-proxy-data:/data \
    lucaslorentz/caddy-docker-proxy:2.13.1-alpine >/dev/null; then
    [ -z "$(docker ps -q --filter label=tessery.proxy)" ] || return 0
    echo "Could not start the proxy. Ports 80 and 443 on the host must be free, or used by a proxy labelled tessery.proxy=true."
    exit 1
  fi
}

check_https() {
  routed || return 0
  remote=$1
  proxy=""
  if [ -z "$remote" ]; then
    me=$(hostname)
    docker network connect tessery-proxy "$me" >/dev/null 2>&1 || true
    proxy=$(docker inspect -f '{{(index .NetworkSettings.Networks "tessery-proxy").IPAddress}}' "$(docker ps -q --filter label=tessery.proxy | head -n1)")
  fi
  jq -r '.endpoints[]? | select(.url | startswith("https://")) | "\(.name) \(.url)"' "$plan" | while read -r name url; do
    host=${url#https://}
    step "Checking $url"
    insecure=""
    case "$host" in localhost | *.localhost) insecure=-k ;; esac
    i=0
    until curl -fsS -o /dev/null --max-time 5 $insecure ${proxy:+--resolve "$host:443:$proxy"} "$url"; do
      i=$((i + 1))
      if [ "$i" -ge 30 ]; then
        echo "$url does not answer over HTTPS yet. $name is running; check that DNS for $host points at this server and that ports 80 and 443 are open."
        break
      fi
      sleep 2
    done
    [ "$i" -ge 30 ] || echo "$url is live"
  done
  [ -n "$remote" ] || docker network disconnect tessery-proxy "$(hostname)" >/dev/null 2>&1 || true
}

probe() {
  network=$1 ip=$2 port=$3 path=$4
  docker run --rm --network "$network" busybox:1.37 wget -q -O /dev/null -T 3 "http://$ip:$port$path" >/dev/null 2>&1
}

wait_ready() {
  name=$1 id=$2 network="${stack}_default"
  check=$(jq -r --arg n "$name" '.checks[]? | select(.name == $n) | "\(.port) \(.path)"' "$plan")
  i=0
  while [ "$i" -lt 60 ]; do
    state=$(docker inspect -f '{{.State.Status}}' "$id" 2>/dev/null || echo gone)
    [ "$state" = running ] || { [ "$state" = created ] || [ "$state" = restarting ]; } || return 1
    if [ "$state" = running ]; then
      if [ -z "$check" ]; then
        [ "$i" -ge 2 ] && return 0
      else
        ip=$(docker inspect -f "{{with index .NetworkSettings.Networks \"$network\"}}{{.IPAddress}}{{end}}" "$id")
        set -- $check
        [ -n "$ip" ] && probe "$network" "$ip" "$1" "$2" && return 0
      fi
    fi
    i=$((i + 1))
    sleep 2
  done
  return 1
}

rolling_up() {
  compose="docker compose -p $stack -f deploy/$TESSERY_ENV/compose.yaml --env-file $compose_env"
  data=$(jq -r '.rollout[] | select(.kind == "statefulset") | .name' "$plan")
  apps=$(jq -r '.rollout[] | select(.kind == "deployment") | .name' "$plan")
  if [ -n "$data" ]; then
    step "Starting data stores"
    $compose up -d --no-deps --wait --wait-timeout 300 $data
  fi
  for name in $apps; do
    old=$(docker ps -q --filter "label=com.docker.compose.project=$stack" --filter "label=com.docker.compose.service=$name")
    if [ -z "$old" ]; then
      step "Starting $name"
      $compose up -d --no-deps "$name"
      for id in $(docker ps -q --filter "label=com.docker.compose.project=$stack" --filter "label=com.docker.compose.service=$name"); do
        wait_ready "$name" "$id" || { echo "$name did not become ready"; $compose logs --tail 40 "$name" || true; exit 1; }
      done
      continue
    fi
    count=$(echo "$old" | wc -l | tr -d ' ')
    step "Starting the new $name next to the running one"
    $compose up -d --no-deps --no-recreate --scale "$name=$((count * 2))" "$name"
    new=$(docker ps -q --filter "label=com.docker.compose.project=$stack" --filter "label=com.docker.compose.service=$name" | grep -v -F "$old" || true)
    for id in $new; do
      if ! wait_ready "$name" "$id"; then
        echo "The new $name did not become ready, so the running one keeps serving. Its last log lines:"
        docker logs --tail 40 "$id" 2>&1 || true
        docker rm -f $new >/dev/null 2>&1 || true
        exit 1
      fi
    done
    first=$(echo "$new" | head -n 1)
    address=$(docker inspect -f "{{with index .NetworkSettings.Networks \"${stack}_default\"}}{{.IPAddress}}{{end}}" "$first")
    if ! (check_contract "${stack}_default" "$host" "$name" "$address"); then
      echo "The new $name does not match its design, so the running one keeps serving."
      docker rm -f $new >/dev/null 2>&1 || true
      exit 1
    fi
    contract_checked="$contract_checked $name"
    step "Stopping the old $name"
    docker stop -t 15 $old >/dev/null
    docker rm $old >/dev/null
    echo "$name switched to the new version with no downtime"
  done
  $compose up -d --no-recreate --remove-orphans >/dev/null
}

use_docker_host() {
  host=${TESSERY_DOCKER_HOST:-$(jq -r '.target.host // empty' "$plan")}
  [ -n "$host" ] || return 0
  export DOCKER_HOST="$host"
  case "$host" in ssh://*) ;; *) return 0 ;; esac
  if [ ! -s /work/.tessery/ssh_key ]; then
    echo "$host needs the SSH_PRIVATE_KEY secret. Add it under the environment's secrets."
    exit 2
  fi
  mkdir -p ~/.ssh && chmod 700 ~/.ssh
  cp /work/.tessery/ssh_key ~/.ssh/id_tessery && chmod 600 ~/.ssh/id_tessery
  check=accept-new
  if [ -s /work/.tessery/known_hosts ]; then
    cp /work/.tessery/known_hosts ~/.ssh/known_hosts
    check=yes
  fi
  cat > ~/.ssh/config <<EOF
Host *
  IdentityFile ~/.ssh/id_tessery
  IdentitiesOnly yes
  StrictHostKeyChecking $check
  ServerAliveInterval 30
  ConnectTimeout 15
EOF
  step "Connecting to $host"
  if ! docker version --format 'Docker {{.Server.Version}} on the remote host' 2>&1; then
    echo "Could not reach Docker at $host. Check the address, that the key's user may run docker, and that sshd allows it."
    exit 1
  fi
  if [ "$check" = accept-new ]; then
    echo "Host key trusted on first use. Pin it by saving this as the SSH_KNOWN_HOSTS secret:"
    cat ~/.ssh/known_hosts
  fi
}

# A plan saved before approval is applied as it is, so what gets created is what the approver saw.
terraform_in() {
  dir=$1
  pid=$(basename "$dir")
  saved=/work/.tessery/plans/$pid.tfplan
  flock /terraform/.lock terraform -chdir="$dir" init -no-color -input=false \
    -backend-config=/work/.tessery/backend.hcl -backend-config="key=terraform/$TESSERY_PROJECT/$TESSERY_ENV/$pid.tfstate"
  case "$action" in
    plan)
      terraform -chdir="$dir" plan -no-color -input=false -out="$saved"
      ;;
    deploy)
      [ -f "$saved" ] || terraform -chdir="$dir" plan -no-color -input=false -out="$saved"
      step "Applying the plan for $pid"
      terraform -chdir="$dir" apply -no-color -input=false "$saved"
      terraform -chdir="$dir" output -json | jq -c 'to_entries[] | {name: .key, value: .value.value}' | while read -r o; do
        echo "::output::$o"
      done
      ;;
    destroy)
      terraform -chdir="$dir" destroy -no-color -input=false -auto-approve
      ;;
  esac
}

cloud() {
  . /work/.tessery/terraform.env
  export TF_IN_AUTOMATION=1 TF_INPUT=0 TF_PLUGIN_CACHE_DIR=/terraform/plugins
  mkdir -p "$TF_PLUGIN_CACHE_DIR" /work/.tessery/plans
  for dir in $(jq -r '.infra[]?' "$plan"); do
    step "Terraform for $(basename "$dir")"
    terraform_in "$dir"
  done
  for pid in ${TESSERY_RETIRED:-}; do
    dir=/work/.tessery/retired/$pid
    mkdir -p "$dir"
    jq -r --arg p "$pid" '.retired[$p] | keys[]' "$plan" | while read -r f; do
      jq -r --arg p "$pid" --arg f "$f" '.retired[$p][$f]' "$plan" > "$dir/$f"
    done
    step "Removing what earlier releases created on $pid"
    terraform_in "$dir"
  done
}

action=${TESSERY_ACTION:-deploy}
if [ "$action" != deploy ]; then
  case "$kind" in
    cloud)
      if [ "$action" = stop ]; then
        echo "A cloud environment isn't stopped. Destroy it to remove what it created."
      else
        cloud
      fi
      ;;
    docker)
      use_docker_host
      if [ "$action" = destroy ]; then
        step "Removing $stack and its data"
        docker compose -p "$stack" down --volumes --remove-orphans
        docker images --format '{{.Repository}}:{{.Tag}}' | grep "^tessery/$project/" | xargs -r docker rmi -f >/dev/null 2>&1 || true
      else
        step "Stopping $stack (data is kept)"
        docker compose -p "$stack" down --remove-orphans
      fi
      ;;
    kubernetes)
      export KUBECONFIG=/work/.tessery/kubeconfig
      ns=$(jq -r .namespace "$plan")
      if [ "$action" = destroy ]; then
        step "Deleting namespace $ns"
        kubectl delete namespace "$ns" --ignore-not-found --wait=false
      else
        step "Scaling $ns to zero (volumes are kept)"
        kubectl -n "$ns" scale deployment,statefulset --all --replicas=0
      fi
      ;;
  esac
  step "Done"
  exit 0
fi

# Runs deploy/<env>/contract.json: HTTP checks made from the API and database design. Each check names the request and
# what it expects; the first one that fails stops the release with its name, after sending the cleanup checks not yet
# reached so no test record is left behind. On a remote server the requests run in a short-lived curl container on the
# stack's network, since the runner cannot join a network on another machine.
# With a service and an address it checks only that service, at that address: a rolling deploy uses this to check the
# new containers before the old ones stop serving.
contract_checked=""

# Fills {{name}} placeholders in check number $1 from the saved values.
contract_check() {
  jq -c --slurpfile v "$contract_vars" --argjson i "$1" '
    def fill: reduce ($v[0] | to_entries[]) as $e (.; gsub("\\{\\{" + $e.key + "\\}\\}"; $e.value));
    .[$i] | .path |= fill | (if .shape then .shape |= fill else . end) | (if .body then .body |= walk(if type == "string" then fill else . end) else . end)' "$contract_checks"
}

# Sends one filled check; sets $code and writes the response to $contract_body.
contract_send() {
  method=$(printf '%s' "$1" | jq -r .method)
  url=$(printf '%s' "$1" | jq -r --arg a "$contract_address" '"http://\(if $a == "" then .service else $a end):\(.port)\(.path)"')
  data=$(printf '%s' "$1" | jq -c '.body // empty')
  set -- -s --max-time 15 -X "$method"
  [ -z "$data" ] || set -- "$@" -H 'content-type: application/json' --data "$data"
  if [ -z "$contract_remote" ]; then
    code=$(curl "$@" -o "$contract_body" -w '%{http_code}' "$url" || echo 000)
  else
    out=$(docker run --rm --network "$contract_network" curlimages/curl:8.11.1 "$@" -w '\n%{http_code}' "$url" || printf '\n000')
    code=$(printf '%s\n' "$out" | tail -n 1)
    printf '%s\n' "$out" | sed '$d' > "$contract_body"
  fi
}

# Stops the release with $1, first sending the cleanup checks from number $2 on whose values are known.
contract_fail() {
  echo "::error::$1"
  head -c 600 "$contract_body" 2>/dev/null; echo
  j=$2
  while [ "$j" -lt "$contract_total" ]; do
    check=$(contract_check "$j")
    if printf '%s' "$check" | jq -e '.cleanup and (.path | contains("{{") | not)' >/dev/null; then
      contract_send "$check"
      echo "cleaned up: $(printf '%s' "$check" | jq -r .name) ($code)"
    fi
    j=$((j + 1))
  done
  exit 1
}

check_contract() {
  contract_network=$1 contract_remote=$2 only=${3:-} contract_address=${4:-}
  file="deploy/$TESSERY_ENV/contract.json"
  [ -f "$file" ] || return 0
  contract_checks=/tmp/contract-checks.json contract_vars=/tmp/contract-vars.json contract_body=/tmp/contract-body
  jq --arg only "$only" --arg checked "$contract_checked" '[.checks[] | select(($only == "" or .service == $only) and (.service as $s | ($checked | split(" ") | index($s)) | not))]' "$file" > "$contract_checks"
  contract_total=$(jq length "$contract_checks")
  [ "$contract_total" -gt 0 ] || return 0
  step "Checking ${only:-the API} against its design ($contract_total checks, $(jq -r .mode "$file"))"
  jq -n --arg run "${TESSERY_RELEASE:-$(date +%s)}" --arg uuid "$(cat /proc/sys/kernel/random/uuid)" --arg num "$(date +%s)" '{run: $run, uuid: $uuid, run_num: $num}' > "$contract_vars"
  if [ -z "$contract_remote" ]; then
    docker network connect "$contract_network" "$(hostname)" >/dev/null 2>&1 || true
  fi
  i=0
  while [ "$i" -lt "$contract_total" ]; do
    check=$(contract_check "$i")
    name=$(printf '%s' "$check" | jq -r .name)
    contract_send "$check"
    # Values are saved before the response is judged: a create that answers unexpectedly may still have made a record,
    # and its cleanup needs the id.
    printf '%s' "$check" | jq -r '.save // {} | to_entries[] | "\(.key) \(.value)"' | while read -r key expr; do
      value=$(jq -r "$expr // empty" "$contract_body" 2>/dev/null || true)
      [ -z "$value" ] || { jq --arg k "$key" --arg v "$value" '.[$k] = $v' "$contract_vars" > "$contract_vars.next" && mv "$contract_vars.next" "$contract_vars"; }
    done
    if ! printf '%s' "$check" | jq -e --argjson c "${code:-0}" 'any(.status[]; . == $c)' >/dev/null; then
      contract_fail "API check failed: $name. It answered $code, the design expects $(printf '%s' "$check" | jq -r '.status | map(tostring) | join(" or ")')." "$((i + 1))"
    fi
    shape=$(printf '%s' "$check" | jq -r '.shape // empty')
    if [ -n "$shape" ] && ! jq -e "$shape" "$contract_body" >/dev/null 2>&1; then
      fields=$(printf '%s' "$check" | jq -c '.fields // []')
      missing=$(jq -r --argjson f "$fields" '(if type == "array" then ([.[] | select(type == "object")][0] // {}) else . end) as $o | if ($o | type) == "object" then [$f[] | select(. as $k | $o | has($k) | not)] | join(", ") else "" end' "$contract_body" 2>/dev/null || true)
      contract_fail "API check failed: $name. The response does not have the fields the design gives it${missing:+ (missing: $missing)}." "$((i + 1))"
    fi
    echo "passed: $name"
    i=$((i + 1))
  done
  if [ -z "$contract_remote" ]; then
    docker network disconnect "$contract_network" "$(hostname)" >/dev/null 2>&1 || true
  fi
}

case "$kind" in
  docker)
    use_docker_host
    export TESSERY_IMAGE_PREFIX="tessery/$project/" TESSERY_TAG
    build "$TESSERY_IMAGE_PREFIX"
    ensure_proxy
    if [ "$(jq -r '.strategy // "recreate"' "$plan")" != recreate ] && routed && [ -n "$(docker ps -q --filter "label=com.docker.compose.project=$stack")" ]; then
      rolling_up
    else
      step "Starting $stack"
      docker compose -p "$stack" -f "deploy/$TESSERY_ENV/compose.yaml" --env-file "$compose_env" up -d --remove-orphans --wait --wait-timeout 300
    fi
    [ -n "$host" ] || check_http "${stack}_default"
    check_contract "${stack}_default" "$host"
    check_https "$host"
    prune_images "$TESSERY_IMAGE_PREFIX"
    ;;
  kubernetes)
    export KUBECONFIG=/work/.tessery/kubeconfig
    registry=$(jq -r '.target.registry // empty' "$plan")
    ns=$(jq -r .namespace "$plan")
    prefix="${registry:+$registry/}$project/"
    if [ -n "$registry" ]; then build "$prefix" push; else build "$prefix"; fi
    step "Applying manifests to $ns"
    kubectl create namespace "$ns" --dry-run=client -o yaml | kubectl apply -f -
    kubectl -n "$ns" create secret generic tessery-secrets --from-env-file="$secrets" --dry-run=client -o yaml | kubectl apply -f -
    manifest=/work/.tessery/k8s.yaml
    sed -e "s#__TESSERY_IMAGE_PREFIX__#$prefix#g" -e "s#__TESSERY_TAG__#$TESSERY_TAG#g" "deploy/$TESSERY_ENV/k8s.yaml" > "$manifest"
    # An autoscaled Deployment leaves out replicas. Dropping it from the last applied state first keeps
    # kubectl apply from resetting the running Deployment to one replica.
    kubectl apply --dry-run=client -f "$manifest" -o name | sed -n 's#^horizontalpodautoscaler.autoscaling/##p' | while read -r name; do
      last=$(kubectl -n "$ns" get deployment "$name" -o jsonpath='{.metadata.annotations.kubectl\.kubernetes\.io/last-applied-configuration}' 2>/dev/null || true)
      if [ -n "$last" ] && printf '%s' "$last" | jq -e '.spec.replicas != null' >/dev/null; then
        kubectl -n "$ns" annotate deployment "$name" --overwrite "kubectl.kubernetes.io/last-applied-configuration=$(printf '%s' "$last" | jq -c 'del(.spec.replicas)')" >/dev/null
      fi
    done
    applied=$(kubectl apply -f "$manifest" -o name)
    printf '%s\n' "$applied"
    kubectl -n "$ns" get hpa,pdb -l "app.kubernetes.io/part-of=$project,tessery.dev/environment=$TESSERY_ENV" -o name | { grep -vxF "$applied" || true; } | while read -r stale; do
      echo "Removing $stale, the design no longer asks for it"
      kubectl -n "$ns" delete "$stale"
    done
    jq -r '.rollout[] | "\(.kind) \(.name)"' "$plan" | while read -r k name; do
      step "Waiting for $name"
      kubectl -n "$ns" rollout status "$k/$name" --timeout=300s
    done
    prune_images "$prefix"
    ;;
  cloud)
    cloud
    ;;
  *)
    echo "Nothing to run for a $kind target."
    ;;
esac

jq -c '.endpoints[]?' "$plan" | while read -r e; do echo "::endpoint::$e"; done
step "Done"
