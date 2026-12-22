export default {
  server: { proxy: { "/api": "http://127.0.0.1:8000" } },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes("/three/build/three.module")) return "webgl";
          if (id.includes("/three/build/three.core")) return "geometry";
        },
      },
    },
  },
};
