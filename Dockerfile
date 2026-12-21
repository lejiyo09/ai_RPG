# 크롬이 들어 있는 Playwright 공식 이미지 (package.json의 playwright 버전과 같아야 함)
FROM mcr.microsoft.com/playwright:v1.66.1-noble
WORKDIR /app
COPY package.json ./
RUN npm install --omit=dev
COPY runner.js bot.js ./
ENV NODE_ENV=production
CMD ["node", "runner.js"]
