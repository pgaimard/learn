# Dépendances d'exécution seules. Cette étape ne dépend que de package-lock.json : tant
# qu'il ne change pas, node_modules reste en cache d'une version à l'autre, dans l'image
# finale comprise.
FROM node:26.13.0-alpine AS deps
WORKDIR /app
COPY api/package.json api/package-lock.json ./
# Sans les dépendances facultatives : la seule de poids est le moteur de rendu que pdfjs-dist
# propose pour dessiner les pages (28 Mo), alors que l'application n'en lit que le texte.
# De pdfjs-dist ne restent que les deux fichiers chargés pour cette lecture : le reste
# (visionneuse, variantes, cartes de source) pèse plus de 30 Mo.
RUN --mount=type=cache,target=/root/.npm npm ci --omit=dev --omit=optional \
    && cd node_modules/pdfjs-dist \
    && find . -type f \
        ! -path ./legacy/build/pdf.mjs ! -path ./legacy/build/pdf.worker.mjs \
        ! -path ./package.json ! -path ./LICENSE -delete \
    && find . -type d -empty -delete

FROM node:26.13.0-alpine AS build
WORKDIR /app
COPY api/package.json api/package-lock.json ./
RUN --mount=type=cache,target=/root/.npm npm ci
COPY api/ ./
RUN npm run build

FROM node:26.13.0-alpine
ENV NODE_ENV=production
# pg_dump, pour l'export de toute la donnée depuis l'écran d'administration. Sa version
# majeure suit celle de la base (compose.yaml) : pg_dump refuse une base plus récente que lui.
RUN apk add --no-cache postgresql18-client
# Le volume des fichiers envoyés hérite de ce dossier et de son propriétaire.
RUN mkdir -p /data/uploads && chown node:node /data/uploads
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
# Référence du format du contenu, que le serveur MCP donne à lire à l'IA. L'application la
# cherche à côté de son dossier, comme dans le dépôt.
COPY contracts/README.md /contracts/README.md
# Ce qui change à chaque version vient en dernier, pour garder en cache ce qui précède.
COPY api/package.json ./
COPY --from=build /app/dist ./dist
USER node
EXPOSE 3000
CMD ["node", "dist/main.js"]
