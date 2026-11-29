import Head from 'next/head';
import { useEffect, useState } from 'react';
import { toast } from 'react-hot-toast';
import { MdDeleteForever, MdFolderOpen, MdInfo, MdSave, MdSchool, MdWifiOff } from 'react-icons/md';
import { MainLayout } from '@/components/Layouts';
import { Button } from '@/components/Buttons';
import { useOfflineMeta, useOpenBackup } from '@/offline/components';
import { downloadBackup, loadSampleData, startEmpty } from '@/offline/backup';
import { requestPersistence } from '@/offline/store';
import { APP_VERSION, DATA_FORMAT } from '@/lib/data-format.mjs';

const LABELS = { teachers: 'Teachers', subjects: 'Subjects', rooms: 'Rooms', courses: 'Courses', schedules: 'Class schedules' };

function when(iso) {
  if (!iso) return 'never';
  const d = new Date(iso);
  return d.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
}

function Section({ title, description, children }) {
  return (
    <section className="flex flex-col gap-3 rounded-lg border border-gray-200 p-5">
      <div>
        <h2 className="font-display text-lg font-semibold">{title}</h2>
        {description && <p className="text-sm text-gray-500">{description}</p>}
      </div>
      {children}
    </section>
  );
}

export default function DataPage() {
  const meta = useOfflineMeta();
  const { input, open } = useOpenBackup();
  const [persisted, setPersisted] = useState(null);
  const [storage, setStorage] = useState(null);

  useEffect(() => {
    navigator.storage?.persisted?.().then(setPersisted).catch(() => {});
    navigator.storage?.estimate?.().then(setStorage).catch(() => {});
  }, [meta]);

  const confirmReplace = (what) =>
    window.confirm(
      `${what} will REPLACE everything currently saved in this browser (teachers, subjects, rooms, courses and schedules).\n\nSave a backup first if you might need it. Continue?`
    );

  async function run(fn, message) {
    try {
      await fn();
      toast.success(message);
      window.location.reload();
    } catch (error) {
      toast.error(error.message);
    }
  }

  return (
    <>
      <Head>
        <title>Data & backup | Class Scheduler</title>
        <meta name="viewport" content="width=device-width, initial-scale=1" />
      </Head>
      <div className="flex w-full max-w-[900px] flex-col gap-6 p-6">
        <div className="flex gap-2 rounded-lg bg-primary-50 p-4 text-sm text-primary-900">
          <MdWifiOff size={20} className="flex-shrink-0 text-primary-500" />
          <p>
            This app works <b>without internet</b>. Everything you enter is saved automatically, but only in{' '}
            <b>this browser on this computer</b>, like a file that hasn&apos;t been copied anywhere. Use{' '}
            <b>Save backup</b> to keep a copy, move it to another computer, or share it.
          </p>
        </div>

        <Section title="What's saved on this device">
          {!meta ? (
            <p className="text-sm text-gray-400">Loading…</p>
          ) : (
            <>
              <div className="stagger grid grid-cols-2 gap-3 sm:grid-cols-5">
                {Object.entries(LABELS).map(([key, label]) => (
                  <div key={key} className="rounded-lg border border-gray-200 p-3">
                    <p className="text-xs text-gray-500">{label}</p>
                    <p className="font-display text-xl font-semibold">{meta.counts[key] || 0}</p>
                  </div>
                ))}
              </div>
              <ul className="text-sm text-gray-600">
                <li>
                  <b>Last change:</b> {when(meta.updatedAt)}
                </li>
                <li>
                  <b>Last backup file:</b> {when(meta.lastBackupAt)}
                  {meta.changesSinceBackup > 0 && ` (${meta.changesSinceBackup} change${meta.changesSinceBackup > 1 ? 's' : ''} since)`}
                </li>
                <li>
                  <b>App version:</b> {APP_VERSION} · <b>Data format:</b> {DATA_FORMAT}{' '}
                  <span className="text-gray-400">(backups from older versions open and are upgraded automatically)</span>
                </li>
                {storage && (
                  <li>
                    <b>Space used:</b> {(storage.usage / 1024 / 1024).toFixed(1)} MB
                  </li>
                )}
              </ul>
            </>
          )}
        </Section>

        <Section title="Backup file" description="Like saving an Excel file: one .json file with everything in it.">
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => (downloadBackup(), toast.success('Backup saved to your Downloads'))}>
              <MdSave size={20} /> Save backup
            </Button>
            <Button secondary onClick={() => confirmReplace('Opening a backup') && open()}>
              <MdFolderOpen size={20} /> Open backup
            </Button>
            {input}
          </div>
          <p className="flex gap-1 text-xs text-gray-500">
            <MdInfo size={14} className="mt-[1px] flex-shrink-0" />
            To use your data on another computer: Save backup here, copy the file (USB, email, Drive), then Open backup there.
          </p>
        </Section>

        <Section title="Keep data safe in this browser">
          <p className="text-sm text-gray-600">
            {persisted
              ? '✅ This browser has agreed to keep the data and not clear it on its own.'
              : 'Browsers may clear saved site data when the computer is low on space. Ask this browser to keep it:'}
          </p>
          {!persisted && (
            <div>
              <Button
                small
                secondary
                onClick={async () => {
                  const ok = await requestPersistence();
                  setPersisted(ok);
                  toast[ok ? 'success' : 'error'](ok ? 'This browser will keep the data' : 'The browser said no. Save backups regularly.');
                }}
              >
                Keep my data
              </Button>
            </div>
          )}
          <p className="text-xs text-gray-500">
            Clearing the browser&apos;s history or site data (&quot;cookies and site data&quot;) for this app deletes it, so keep a backup file.
          </p>
        </Section>

        <Section title="Start over" description="Both options replace everything currently saved in this browser.">
          <div className="flex flex-wrap gap-2">
            <Button secondary onClick={() => confirmReplace('Loading the sample data') && run(loadSampleData, 'Sample data loaded')}>
              <MdSchool size={20} /> Load sample data
            </Button>
            <button
              type="button"
              onClick={() => confirmReplace('Erasing') && run(startEmpty, 'Everything erased')}
              className="press flex items-center gap-1 rounded-lg border border-danger-400 px-4 py-3 font-display font-medium text-danger-600 hover:bg-danger-100"
            >
              <MdDeleteForever size={20} /> Erase everything
            </button>
          </div>
        </Section>
      </div>
    </>
  );
}

DataPage.getLayout = function getLayout(page) {
  return <MainLayout name="Data & backup">{page}</MainLayout>;
};
