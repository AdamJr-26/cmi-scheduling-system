import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { toast } from 'react-hot-toast';
import {
  MdFolderOpen,
  MdInsertDriveFile,
  MdSave,
  MdSchool,
  MdWarning,
  MdWifiOff,
} from 'react-icons/md';
import { getMeta, subscribe, whenReady, requestPersistence } from './store';
import { APP_NAME } from '@/lib/school-profile.mjs';
import SchoolProfileForm from '@/components/School/SchoolProfileForm';
import useSchoolProfile from '@/components/School/useSchoolProfile';
import {
  downloadBackup,
  loadSampleData,
  openBackupFile,
  startEmpty,
} from './backup';

/** Live info about the offline database (counts, last backup, ...). */
export function useOfflineMeta() {
  const [meta, setMeta] = useState(null);
  useEffect(() => {
    let alive = true;
    // how long ago the last backup was, worked out here (not while rendering)
    const withAge = (m) => ({
      ...m,
      backupAgeMs: m.lastBackupAt
        ? Date.now() - new Date(m.lastBackupAt).getTime()
        : Infinity,
    });
    whenReady().then(() => alive && setMeta(withAge(getMeta())));
    const off = subscribe((m) => alive && setMeta(withAge(m)));
    return () => {
      alive = false;
      off();
    };
  }, []);
  return meta;
}

// no school data yet (the settings - rules, school profile - don't count)
export const isEmpty = (meta) =>
  !!meta && Object.entries(meta.counts).every(([name, n]) => name === 'settings' || n === 0);

/** A hidden file input + a function that opens it and loads the chosen backup. */
export function useOpenBackup() {
  const inputRef = useRef(null);
  const input = (
    <input
      ref={inputRef}
      type="file"
      accept=".json,application/json"
      className="hidden"
      onChange={async (e) => {
        const file = e.target.files?.[0];
        e.target.value = '';
        if (!file) return;
        try {
          await openBackupFile(file);
          toast.success('Backup opened');
          window.location.reload();
        } catch (error) {
          toast.error(error.message);
        }
      }}
    />
  );
  return { input, open: () => inputRef.current?.click() };
}

function Option({ icon: Icon, title, text, onClick, primary, busy }) {
  return (
    <button
      type="button"
      disabled={busy}
      onClick={onClick}
      className={`press flex items-start gap-3 rounded-lg border p-4 text-left transition-colors disabled:opacity-60 ${
        primary
          ? 'border-primary-500 bg-primary-50 hover:bg-primary-100'
          : 'border-gray-200 hover:bg-gray-50'
      }`}
    >
      <Icon size={26} className="mt-0.5 flex-shrink-0 text-primary-500" />
      <span>
        <span className="block font-display font-semibold">{title}</span>
        <span className="block text-sm text-gray-500">{text}</span>
      </span>
    </button>
  );
}

/** First run on this device: choose how to start. */
export function WelcomeScreen() {
  const meta = useOfflineMeta();
  const { input, open } = useOpenBackup();
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState('choose');
  if (!meta || meta.blocked || meta.initialized || !isEmpty(meta)) return null;

  const run = async (fn, message) => {
    setBusy(true);
    try {
      await fn();
      await requestPersistence();
      toast.success(message);
      window.location.reload();
    } catch (error) {
      toast.error(error.message);
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center overflow-y-auto bg-ship-gray-900/30 p-4">
      <div className="animate-pop flex w-full max-w-[560px] flex-col gap-4 rounded-lg bg-white p-6 shadow-xl">
        {step === 'choose' ? (
          <>
            <div>
              <h1 className="font-display text-2xl font-semibold">Welcome to {APP_NAME}</h1>
              <p className="mt-1 flex items-center gap-1 text-sm text-gray-500">
                <MdWifiOff size={16} /> Works without internet. Everything is saved on this device.
              </p>
            </div>
            <Option
              busy={busy}
              primary
              icon={MdSchool}
              title="Set up my school"
              text="Enter your school's name, logo and levels, then add your teachers, subjects, rooms and courses."
              onClick={() => setStep('school')}
            />
            <Option
              busy={busy}
              icon={MdInsertDriveFile}
              title="Try it with sample data"
              text="A sample school with teachers, subjects, rooms and courses, ready for Auto-schedule."
              onClick={() =>
                run(async () => {
                  await loadSampleData();
                  await saveProfile(SAMPLE_PROFILE);
                }, 'Sample data loaded')
              }
            />
            <Option
              busy={busy}
              icon={MdFolderOpen}
              title="Open a backup file"
              text="Continue from a backup saved on this or another computer."
              onClick={open}
            />
            {input}
          </>
        ) : (
          <>
            <div>
              <button type="button" className="mb-2 text-sm text-primary-600 hover:underline" onClick={() => setStep('choose')}>
                ← Back
              </button>
              <h1 className="font-display text-2xl font-semibold">Set up your school</h1>
              <p className="mt-1 text-sm text-gray-500">You can change this later on the School setup page.</p>
            </div>
            <SchoolProfileForm
              compact
              submitLabel="Start"
              onSaved={async (profile) => {
                // start a new, empty file, then keep the profile in it
                await startEmpty();
                await saveProfile(profile);
                await requestPersistence();
                toast.success(`Welcome, ${profile.shortName || profile.name}!`);
                window.location.reload();
              }}
            />
          </>
        )}
      </div>
    </div>
  );
}

/** The data in this browser was saved by a newer version: don't touch it. */
export function NewerVersionScreen() {
  const meta = useOfflineMeta();
  if (!meta?.blocked) return null;
  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-ship-gray-900/40 p-4">
      <div className="flex w-full max-w-[480px] flex-col gap-3 rounded-lg bg-white p-6 shadow-xl">
        <h1 className="font-display text-xl font-semibold">Please update the app</h1>
        <p className="text-sm text-gray-600">{meta.blocked}</p>
        <p className="text-sm text-gray-600">
          Your data is safe and hasn&apos;t been changed. If you just installed an update, reload to finish it.
        </p>
        <div>
          <button type="button" onClick={() => window.location.reload()} className="press rounded-lg bg-primary-500 px-4 py-2 font-display font-medium text-white hover:bg-primary-600">
            Reload
          </button>
        </div>
      </div>
    </div>
  );
}

const SAMPLE_PROFILE = { name: 'Sample School', shortName: 'SAMPLE', logo: '', levels: ['college', 'shs'] };

async function saveProfile(profile) {
  const res = await window.fetch('/api/school-profile', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ profile }),
  });
  const result = await res.json();
  if (!result?.success) throw new Error(result?.errorMessage || 'Could not save the school profile.');
}

/** Ask to name the school when data was opened without a profile (old backups). */
export function SchoolNameReminder() {
  const meta = useOfflineMeta();
  const { isSetUp, isLoading } = useSchoolProfile();
  if (!meta || isEmpty(meta) || isLoading || isSetUp) return null;
  return (
    <div className="mx-6 mt-4 flex flex-wrap items-center gap-2 rounded-lg bg-primary-50 px-4 py-2 text-sm text-primary-900 print:hidden">
      <MdSchool size={18} className="flex-shrink-0 text-primary-500" />
      <span>Add your school&apos;s name and logo so they appear in the app and on printed timetables.</span>
      <Link href="/school-rules" className="ml-auto font-medium underline">
        School setup
      </Link>
    </div>
  );
}

const DAY = 24 * 60 * 60 * 1000;

/** A gentle reminder to save a backup after many changes. */
export function BackupReminder() {
  const meta = useOfflineMeta();
  if (!meta || isEmpty(meta)) return null;
  const old = meta.backupAgeMs > 7 * DAY;
  // after many changes, or a few changes when the last backup is old (or none yet)
  if (meta.changesSinceBackup < 15 && !(old && meta.changesSinceBackup >= 5)) return null;
  return (
    <div className="mx-6 mt-4 flex flex-wrap items-center gap-2 rounded-lg bg-warning-100 px-4 py-2 text-sm text-warning-800 print:hidden">
      <MdWarning size={18} className="flex-shrink-0" />
      <span>
        {meta.lastBackupAt
          ? 'You have changes that are not in a backup file yet.'
          : "You haven't saved a backup file yet."}{' '}
        Your data lives only in this browser.
      </span>
      <button
        type="button"
        onClick={downloadBackup}
        className="press ml-auto flex items-center gap-1 rounded-md bg-white px-3 py-1 font-medium text-warning-900 hover:bg-warning-200"
      >
        <MdSave size={16} /> Save backup
      </button>
      <Link href="/data" className="text-warning-900 underline">
        More
      </Link>
    </div>
  );
}
