import { install } from "./music-server.mjs";
export default {
  plugins: [
    {
      name: "uta-local-lyrics",
      configureServer: install,
      configurePreviewServer: install,
    },
  ],
};
