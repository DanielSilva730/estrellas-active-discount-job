FROM node:20-alpine

WORKDIR /app

COPY package.json package-lock.json* yarn.lock* ./
RUN npm ci --omit=dev --silent || npm install --omit=dev --silent

COPY . .

ENV NODE_ENV=production
# Default backend convention: environment=prod (DEV uses environment=staging).
# This is safe because Cloud Run Job env vars override image ENV at runtime.
ENV environment=prod

# Important for Cloud Run Jobs:
# - Cloud Run can override "args". If we use CMD as ["node","index.js"],
#   overriding args may cause the base image entrypoint to run "node --groupId ..."
#   (treating our args as node options) -> "node: bad option: --groupId".
# - Using ENTRYPOINT fixes this by pinning the command to our script, while allowing args like "--groupId" to be appended.
ENTRYPOINT ["node", "index.js"]
