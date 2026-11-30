FROM node:26-alpine
ENV NODE_ENV=production
WORKDIR /app
COPY package*.json ./
RUN npm install --omit=dev && npm cache clean --force
COPY src ./src
EXPOSE 4000
USER node
CMD ["npm", "run", "start:api"]
