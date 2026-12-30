import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: process.env.BUILD_STANDALONE === "true" ? "standalone" : undefined,
  reactStrictMode: true,
  serverExternalPackages: [
    "ssh2",
    "nodemailer",
    "imapflow",
    "mailparser",
    "sanitize-html",
    "@whiskeysockets/baileys",
    "whatsapp-rust-bridge",
    "pino",
    "qrcode",
    "docx",
    "exceljs",
    "pptxgenjs",
    "jszip",
    "pdfjs-dist",
  ],
  outputFileTracingIncludes: {
    "/api/**/*": [
      "./node_modules/generator-function/**/*",
      "./node_modules/async-function/**/*",
      "./node_modules/pdfjs-dist/legacy/build/**/*",
    ],
  },
  experimental: {
    middlewareClientMaxBodySize: "150mb",
    serverActions: {
      bodySizeLimit: "10mb",
    },
  },
};

export default nextConfig;

