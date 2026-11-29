import { Html, Head, Main, NextScript } from 'next/document';

export default function Document() {
  return (
    <Html lang="en">
      <Head>
        {/* installable, offline app (PWA) */}
        <link rel="manifest" href="/manifest.webmanifest" />
        <meta name="theme-color" content="#4352ff" />
        <link rel="apple-touch-icon" href="/icons/apple-touch-icon.png" />
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-title" content="Class Scheduler" />
      </Head>
      <body>
        <Main />
        <NextScript />
      </body>
    </Html>
  );
}
