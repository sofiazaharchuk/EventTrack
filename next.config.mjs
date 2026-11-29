/** @type {import('next').NextConfig} */
const nextConfig = {
  poweredByHeader: false,
  experimental: {
    // завантаження сертифікатів/презентацій через server actions
    serverActions: { bodySizeLimit: "26mb" },
    // кеш переходів у браузері: повторні відкриття сторінок і «Назад» — миттєві
    staleTimes: { dynamic: 30, static: 180 },
  },
};

export default nextConfig;
