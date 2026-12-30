// PM2 dùng cho VPS native (không Docker):
// 1. NEXT_STANDALONE=true npm run build && cp -r public .next/standalone/ && cp -r .next/static .next/standalone/.next/
// 2. pm2 start deploy/ecosystem.config.cjs && pm2 save
module.exports = {
  apps: [
    {
      name: "erpirr",
      script: ".next/standalone/server.js",
      cwd: "/opt/erpirr",
      instances: 1,
      exec_mode: "fork",
      max_memory_restart: "512M",
      env: {
        NODE_ENV: "production",
        PORT: 3000,
        HOSTNAME: "127.0.0.1",
      },
    },
  ],
};
