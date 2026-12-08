# LP6 change A (docs/build/LP6.md): the app as it is, in production mode, with
# production dependencies only, run as the non-root user node. .dockerignore is
# an allowlist, so nothing else from the repo reaches the image.
# NODE_ENV=production turns on the D-005 refusal (docs/decisions.md).
FROM node:20-slim
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=8080
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY src ./src
COPY public ./public
USER node
EXPOSE 8080
CMD ["node", "src/server.js"]
