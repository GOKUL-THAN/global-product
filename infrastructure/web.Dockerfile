# NOT YET BUILT OR RUN: Docker is not available on the development machine.
FROM node:22-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY packages packages
RUN npm ci
COPY apps/web apps/web
ARG NEXT_PUBLIC_API_URL
ENV NEXT_PUBLIC_API_URL=$NEXT_PUBLIC_API_URL
RUN npm run build --workspace @gm/web

FROM build AS run
ENV NODE_ENV=production
WORKDIR /app/apps/web
USER node
EXPOSE 3000
CMD ["npm", "run", "start"]
