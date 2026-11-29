import '@/styles/globals.css';
import 'react-grid-layout/css/styles.css';
import 'react-resizable/css/styles.css';
import 'react-tooltip/dist/react-tooltip.css';
import { SWRConfig, useSWRConfig } from 'swr';
import { useEffect, useState } from 'react';
import { Karla, Poppins } from 'next/font/google';
import { Toaster } from 'react-hot-toast';
import { installOfflineApi } from '@/offline/api-router';
import { NewerVersionScreen, WelcomeScreen } from '@/offline/components';
import { APP_NAME } from '@/lib/school-profile.mjs';

// Offline build: answer every fetch('/api/...') inside the browser, before
// any page asks for data.
installOfflineApi();

// Cache the app so it opens without internet (production build only). When
// a new version is installed while the app is open, offer to reload into it.
function RegisterServiceWorker() {
  const [updated, setUpdated] = useState(false);
  useEffect(() => {
    if (process.env.NODE_ENV !== 'production' || !('serviceWorker' in navigator)) return;
    const hadController = !!navigator.serviceWorker.controller;
    const onChange = () => hadController && setUpdated(true);
    navigator.serviceWorker.addEventListener('controllerchange', onChange);
    navigator.serviceWorker.register('/sw.js').catch((error) => console.error('[sw]', error));
    return () => navigator.serviceWorker.removeEventListener('controllerchange', onChange);
  }, []);
  if (!updated) return null;
  return (
    <div className="animate-pop fixed bottom-4 left-1/2 z-[80] flex -translate-x-1/2 items-center gap-3 rounded-lg bg-ship-gray-900 px-4 py-3 text-sm text-white shadow-lg print:hidden">
      A new version of {APP_NAME} is ready.
      <button type="button" onClick={() => window.location.reload()} className="rounded-md bg-white px-3 py-1 font-medium text-ship-gray-900">
        Reload
      </button>
    </div>
  );
}

// After anything is created, edited or deleted through the API, refresh the
// status cards and setup checklist so they always match what just happened.
function RefreshStatusAfterChanges() {
  const { mutate } = useSWRConfig();
  useEffect(() => {
    const originalFetch = window.fetch;
    window.fetch = async (input, init) => {
      const response = await originalFetch(input, init);
      const method = (init?.method || 'GET').toUpperCase();
      const url = typeof input === 'string' ? input : input?.url || '';
      if (method !== 'GET' && url.includes('/api/')) {
        mutate('/api/overview');
        mutate('/api/setup-status');
      }
      return response;
    };
    return () => {
      window.fetch = originalFetch;
    };
  }, [mutate]);
  return null;
}

const karla = Karla({
  subsets: ['latin'],
  variable: '--font-karla',
});

const poppins = Poppins({
  subsets: ['latin'],
  weight: ['100', '200', '300', '400', '500', '600', '700', '800', '900'],
  variable: '--font-poppins',
});

export default function App({ Component, pageProps }) {
  const getLayout = Component.getLayout || ((page) => page);
  const layout = getLayout(<Component {...pageProps} />);
  return (
    <>
      <style jsx global>
        {`
          :root {
            --font-poppins: ${poppins.style.fontFamily};
            --font-karla: ${karla.style.fontFamily};
          }
        `}
      </style>
      <SWRConfig
        value={{
          // refreshInterval: 3000,
          revalidateOnFocus: false,
          fetcher: (resource, init) =>
            fetch(resource, init).then((res) => res.json()),
        }}
      >
        <RefreshStatusAfterChanges />
        <RegisterServiceWorker />
        <WelcomeScreen />
        <NewerVersionScreen />
        <Toaster
          position="bottom-center"
          containerStyle={{
            top: 40,
            left: 40,
            bottom: 40,
            right: 40,
          }}
          toastOptions={{
            duration: 5000,
            className:
              'max-w-[200px] font-body text-white rounded-md shadow-md p-3',
            style: {
              background: '#3c3744',
              color: '#fff',
            },
          }}
        />
        {layout}
      </SWRConfig>
    </>
  );
}
