# Deliberately misconfigured Linux server for the SSH scanner's integration test. Never deploy this.
FROM alpine:3.20@sha256:d9e853e87e55526f6b2917df91a2115c36dd7c696a35be12163d44e6e2a4b6bc
RUN apk add --no-cache openssh iproute2 socat \
 && ssh-keygen -A \
 && adduser -D -s /bin/sh cloudaudit \
 && sed -i 's/^cloudaudit:!/cloudaudit:*/' /etc/shadow \
 && echo 'toor:x:0:0:backdoor:/root:/bin/sh' >> /etc/passwd \
 && chmod 644 /etc/shadow \
 && printf 'PermitRootLogin yes\nPasswordAuthentication yes\n' | cat - /etc/ssh/sshd_config > /tmp/c && mv /tmp/c /etc/ssh/sshd_config
COPY entrypoint.sh /entrypoint.sh
EXPOSE 22
ENTRYPOINT ["sh", "/entrypoint.sh"]
