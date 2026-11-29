import { useRef, useState } from 'react';
import classNames from 'classnames';
import { toast } from 'react-hot-toast';
import { MdCheckBox, MdCheckBoxOutlineBlank, MdImage, MdClose } from 'react-icons/md';
import { DEFAULT_PROFILE, LEVELS } from '@/lib/school-profile.mjs';
import { shrink } from '@/utils/image.upload.local';
import { Button } from '../Buttons';

/** School name, short name, logo and levels. Saves to /api/school-profile. */
export default function SchoolProfileForm({ initial = DEFAULT_PROFILE, submitLabel = 'Save', onSaved, compact = false }) {
  const [form, setForm] = useState({ ...DEFAULT_PROFILE, ...initial });
  const [errors, setErrors] = useState([]);
  const [saving, setSaving] = useState(false);
  const fileRef = useRef(null);
  const set = (patch) => setForm((f) => ({ ...f, ...patch }));

  async function pickLogo(file) {
    if (!file) return;
    if (!file.type.startsWith('image/')) return toast.error('Choose an image file (PNG or JPG).');
    const dataUrl = await new Promise((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.readAsDataURL(file);
    });
    set({ logo: await shrink(dataUrl, 256, 'image/png') });
  }

  async function save(e) {
    e.preventDefault();
    setSaving(true);
    setErrors([]);
    try {
      const res = await fetch('/api/school-profile', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ profile: form }),
      });
      const result = await res.json();
      if (!result?.success) {
        setErrors(result?.error?.errors || [result?.errorMessage || 'Could not save.']);
        return;
      }
      await onSaved?.(result.data.profile);
    } finally {
      setSaving(false);
    }
  }

  const input = 'w-full rounded-lg border border-ship-gray-200 bg-white p-2.5 text-sm focus:outline-none focus:ring-1 focus:ring-primary-500';
  return (
    <form onSubmit={save} className="flex flex-col gap-4">
      <div className={classNames('grid gap-4', { 'sm:grid-cols-[1fr_160px]': !compact })}>
        <label className="flex flex-col gap-1">
          <span className="font-display text-sm font-medium">School name</span>
          <input className={input} value={form.name} maxLength={120} placeholder="e.g. Saint Mary's College" onChange={(e) => set({ name: e.target.value })} autoFocus />
        </label>
        <label className="flex flex-col gap-1">
          <span className="font-display text-sm font-medium">Short name</span>
          <input className={input} value={form.shortName} maxLength={20} placeholder="e.g. SMC" onChange={(e) => set({ shortName: e.target.value })} />
        </label>
      </div>

      <div className="flex flex-col gap-1">
        <span className="font-display text-sm font-medium">Logo (optional)</span>
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="press flex h-16 w-16 items-center justify-center overflow-hidden rounded-full border border-dashed border-gray-300 bg-gray-50 text-gray-400 hover:bg-gray-100"
            aria-label="Choose logo"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {form.logo ? <img src={form.logo} alt="School logo" className="h-full w-full object-cover" /> : <MdImage size={26} />}
          </button>
          <div className="flex flex-col text-xs text-gray-500">
            <button type="button" className="text-left text-sm text-primary-600 hover:underline" onClick={() => fileRef.current?.click()}>
              {form.logo ? 'Change logo' : 'Upload logo'}
            </button>
            {form.logo && (
              <button type="button" className="flex items-center gap-1 text-left hover:text-danger-600" onClick={() => set({ logo: '' })}>
                <MdClose size={14} /> Remove
              </button>
            )}
            <span>PNG or JPG. Shown in the sidebar and on printed timetables.</span>
          </div>
          <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(e) => pickLogo(e.target.files?.[0])} />
        </div>
      </div>

      <div className="flex flex-col gap-1">
        <span className="font-display text-sm font-medium">Levels your school offers</span>
        <div className="flex flex-wrap gap-2">
          {LEVELS.map((l) => {
            const on = form.levels.includes(l.value);
            const Icon = on ? MdCheckBox : MdCheckBoxOutlineBlank;
            return (
              <button
                key={l.value}
                type="button"
                aria-pressed={on}
                onClick={() => set({ levels: on ? form.levels.filter((v) => v !== l.value) : [...form.levels, l.value] })}
                className={classNames('press flex items-center gap-2 rounded-lg border px-3 py-2 text-sm', on ? 'border-primary-500 bg-primary-50 text-primary-900' : 'border-gray-300 text-gray-600')}
              >
                <Icon size={20} className={on ? 'text-primary-500' : 'text-gray-400'} /> {l.label}
              </button>
            );
          })}
        </div>
        <span className="text-xs text-gray-500">Levels you don&apos;t offer are hidden everywhere in the app.</span>
      </div>

      {!!errors.length && (
        <ul className="rounded-lg bg-danger-100 p-3 text-sm text-danger-700">
          {errors.map((e) => (
            <li key={e}>• {e}</li>
          ))}
        </ul>
      )}
      <div>
        <Button type="submit" disabled={saving}>
          {saving ? 'Saving…' : submitLabel}
        </Button>
      </div>
    </form>
  );
}
