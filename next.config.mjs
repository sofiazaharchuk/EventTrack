/** @type {import('next').NextConfig} */
const nextConfig = {
  poweredByHeader: false,
  async headers() {
    return [
      // service worker не має довго кешуватись, інакше оновлення не доходять
      { source: "/sw.js", headers: [{ key: "Cache-Control", value: "no-cache, no-store, must-revalidate" }, { key: "Service-Worker-Allowed", value: "/" }] },
    ];
  },
  experimental: {
    // завантаження сертифікатів/презентацій через server actions
    serverActions: { bodySizeLimit: "26mb" },
    // кеш переходів у браузері: повторні відкриття сторінок і «Назад» — миттєві
    staleTimes: { dynamic: 30, static: 180 },
  },
};

export default nextConfig;
