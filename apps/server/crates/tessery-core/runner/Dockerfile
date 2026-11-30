FROM docker:29-cli@sha256:4e60c31615e83523afbb59773b25d055c0da9edcd5f80a4c6a6eebad49de1a25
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
