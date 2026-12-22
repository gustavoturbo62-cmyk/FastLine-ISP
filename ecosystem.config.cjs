module.exports = {
  apps: [
    {
      name: "fastline-api",
      script: "./apps/api/dist/server.js",
      instances: 1,
      exec_mode: "fork",
      env: {
        NODE_ENV: "production",
        PORT: 3001,
        HOSTING_MODE: "vps",
      },
    },
  ],
};
