FROM gradle:8.10.2-jdk21-alpine
USER root
RUN apk add --no-cache nodejs npm zip bash
USER 10001:10001
WORKDIR /workspace
ENV HOME=/tmp
