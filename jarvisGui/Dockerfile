# Jarvis GUI (React 19 + Vite).
#
# Development image: runs the Vite dev server with HMR so edits on the host are
# reflected live. For a production build see the `prod` stage at the bottom.

FROM node:22-alpine AS dev

WORKDIR /app

# Install dependencies first so source edits do not invalidate this layer.
COPY package.json package-lock.json ./
RUN npm ci

COPY . .

EXPOSE 5173

# --host binds 0.0.0.0 so the port is reachable from outside the container.
CMD ["npm", "run", "dev", "--", "--host", "0.0.0.0", "--port", "5173"]


# --- Production: static build served by nginx ------------------------------
FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM nginx:alpine AS prod
COPY --from=build /app/dist /usr/share/nginx/html
# Single-page app: unknown paths must fall through to index.html or a refresh
# on /lumi returns 404.
RUN printf 'server {\n\
  listen 80;\n\
  root /usr/share/nginx/html;\n\
  index index.html;\n\
  location / { try_files $uri $uri/ /index.html; }\n\
}\n' > /etc/nginx/conf.d/default.conf
EXPOSE 80
