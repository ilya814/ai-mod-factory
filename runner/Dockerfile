FROM node:22-alpine
RUN apk add --no-cache docker-cli
WORKDIR /runner
COPY package.json ./
COPY server.js ./
USER node
EXPOSE 8787
CMD ["node", "server.js"]
