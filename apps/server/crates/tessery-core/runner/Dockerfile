FROM docker:28-cli@sha256:625d9431a9f54c5a2bc90f24f0e1c3d55b1349fd857dd85035f98c2c9acbdd4d
ARG KUBECTL=v1.33.4
ARG TERRAFORM=1.13.5
RUN apk add --no-cache jq curl openssh-client \
 && tessery="$(uname -m | sed 's/x86_64/amd64/;s/aarch64/arm64/')" \
 && curl -fsSL -o /usr/local/bin/kubectl "https://dl.k8s.io/release/${KUBECTL}/bin/linux/${tessery}/kubectl" \
 && chmod +x /usr/local/bin/kubectl \
 && cd /tmp \
 && curl -fsSLO "https://releases.hashicorp.com/terraform/${TERRAFORM}/terraform_${TERRAFORM}_linux_${tessery}.zip" \
 && curl -fsSL "https://releases.hashicorp.com/terraform/${TERRAFORM}/terraform_${TERRAFORM}_SHA256SUMS" | grep "linux_${tessery}.zip" | sha256sum -c - \
 && unzip -q "terraform_${TERRAFORM}_linux_${tessery}.zip" terraform -d /usr/local/bin \
 && rm "terraform_${TERRAFORM}_linux_${tessery}.zip" \
 && docker compose version && docker buildx version && terraform version
WORKDIR /work
