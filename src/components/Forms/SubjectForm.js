import { FormikProvider, Form, useFormik } from 'formik';
import {
  InputField,
  MultiComboBox,
  RadioSelect,
  RadioSelectItem,
} from '../Inputs';
import { Button } from '../Buttons';
import { subjectSchema } from '@/lib/validators/subject-validator';
import { toast } from 'react-hot-toast';
import { useState } from 'react';
import { PopupLoader } from '../Loaders';
import useSchoolProfile from '../School/useSchoolProfile';

// how a subject's weekly hours (1 unit = 1 hour) can be spread over the week
const hoursEach = (units, days) => {
  const h = units / days;
  return h === 1 ? '1 hour' : `${h} hours`;
};
const MEETING_OPTIONS = [
  { value: 0, label: () => 'Auto (Auto-schedule decides)', possible: () => true },
  { value: 1, label: (u) => `1 day: one ${u}-hour class`, possible: (u) => u >= 1 },
  { value: 2, label: (u) => `2 days: ${hoursEach(u, 2)} each`, possible: (u) => u >= 2 },
  { value: 3, label: (u) => `3 days: ${hoursEach(u, 3)} each`, possible: (u) => u >= 3 && u % 3 === 0 },
];

export default function SubjectForm({
  initialData,
  onCancel,
  onAfterSubmit = () => {},
}) {
  const [isLoading, setIsLoading] = useState(false);
  const { levels } = useSchoolProfile();
  const subjectFormik = useFormik({
    initialValues: {
      code: initialData?.code || '',
      name: initialData?.name || '',
      units: initialData?.units || 1,
      teachers: initialData?.assignedTeachers?.length
        ? initialData?.assignedTeachers
        : [],
      semester: initialData?.semester || 1,
      type: initialData?.type || levels[0].value,
      meetingsPerWeek: initialData?.meetingsPerWeek || 0,
    },
    onSubmit: handleSubmit,
    validationSchema: subjectSchema,
  });

  async function handleSubmit(values) {
    try {
      setIsLoading(true);
      const res = await fetch('/api/subjects', {
        method: initialData ? 'PATCH' : 'POST',
        body: JSON.stringify({
          ...values,
          ...(initialData ? { _id: initialData?._id } : {}),
        }),
        headers: { 'Content-Type': 'application/json' },
      });
      const result = await res.json();
      if (result?.success) {
        toast.success(initialData ? 'Subject updated' : 'Subject added');
        onAfterSubmit();
      } else if (result?.error == 'SubjectCodeError') {
        subjectFormik.setFieldError('code', result?.errorMessage);
      } else {
        toast.error(`Can't ${initialData ? 'update' : 'add'} subject`);
      }
      setIsLoading(false);
    } catch (error) {
      console.log(error);
      setIsLoading(false);
      toast.error(`Can't ${initialData ? 'update' : 'add'} subject`);
    }
  }
  return (
    <FormikProvider value={subjectFormik}>
      <PopupLoader
        message={`${initialData ? 'Updating' : 'Adding'} subject`}
        isOpen={isLoading}
      />
      <Form className="flex flex-col gap-6">
        <InputField
          type="text"
          name="code"
          inputClassName="uppercase placeholder:normal-case"
          label="Subject Code"
          placeholder="e.g. APPSDEV"
        />
        <InputField
          type="text"
          name="name"
          label="Subject Name"
          placeholder="e.g. Applications Development"
        />
        <InputField type="number" name="units" label="Units" />
        {/* only when the school offers more than one level */}
        {levels.length > 1 && (
        <RadioSelect
          label="Level"
          error={
            subjectFormik.errors.type && subjectFormik.touched.type
              ? subjectFormik.errors.type
              : null
          }
        >
          <RadioSelectItem
            name="type"
            value="college"
            checked={subjectFormik.values.type == 'college'}
          >
            College
          </RadioSelectItem>
          <RadioSelectItem
            name="type"
            value="shs"
            checked={subjectFormik.values.type == 'shs'}
          >
            Senior High
          </RadioSelectItem>
        </RadioSelect>
        )}
        <RadioSelect
          label="Semester"
          error={
            subjectFormik.errors.semester && subjectFormik.touched.semester
              ? subjectFormik.errors.semester
              : null
          }
        >
          <RadioSelectItem
            name="semester"
            value={1}
            checked={Number(subjectFormik.values.semester) == 1}
          >
            First
          </RadioSelectItem>
          <RadioSelectItem
            name="semester"
            value={2}
            checked={Number(subjectFormik.values.semester) == 2}
          >
            Second
          </RadioSelectItem>
        </RadioSelect>
        <RadioSelect
          label="Meetings per week"
          error={
            subjectFormik.errors.meetingsPerWeek && subjectFormik.touched.meetingsPerWeek
              ? subjectFormik.errors.meetingsPerWeek
              : null
          }
        >
          {MEETING_OPTIONS.map((option) => {
            const units = Number(subjectFormik.values.units) || 0;
            const possible = option.possible(units);
            return (
              <RadioSelectItem
                key={option.value}
                name="meetingsPerWeek"
                value={option.value}
                disabled={!possible}
                checked={Number(subjectFormik.values.meetingsPerWeek) == option.value}
              >
                <span className={possible ? '' : 'text-gray-300'}>
                  {option.label(units)}
                  {!possible && ' (not for ' + units + ' units)'}
                </span>
              </RadioSelectItem>
            );
          })}
        </RadioSelect>
        <MultiComboBox
          label="Choose Teachers"
          placeholder="Enter teacher name..."
          searchUrl="/api/teachers/search"
          selectionType="teacher"
          name="teachers"
          infoMessage="You can add multiple teachers"
        />
        <div className="mb-1 flex gap-2">
          {onCancel && (
            <Button fullWidth type="button" onClick={onCancel} secondary>
              Cancel
            </Button>
          )}
          <Button fullWidth type="submit">
            Done
          </Button>
        </div>
      </Form>
    </FormikProvider>
  );
}
