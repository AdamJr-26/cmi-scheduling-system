import { Tab, Tabs, TabList, TabPanel } from 'react-tabs';
import useSchoolProfile from './useSchoolProfile';

/**
 * Tabs for the levels this school offers (College / Senior High). With only
 * one level there are no tabs, just its content.
 *   <LevelTabs aside={<Button/>}>{(level) => <Table type={level} />}</LevelTabs>
 */
export default function LevelTabs({ children, aside = null, onChange }) {
  const { levels } = useSchoolProfile();
  if (levels.length === 1) {
    return (
      <div className="flex flex-col">
        {aside && <div className="mb-4 flex flex-wrap items-center justify-end gap-4">{aside}</div>}
        {children(levels[0].value)}
      </div>
    );
  }
  return (
    <Tabs className="flex flex-col" onSelect={(index) => onChange?.(levels[index].value)}>
      <div className="mb-4 flex flex-wrap items-center gap-4">
        <TabList className="scrollbar-hide flex w-fit gap-2 overflow-x-auto">
          {levels.map((l) => (
            <Tab key={l.value} selectedClassName="tab-active" className="tab">
              {l.label}
            </Tab>
          ))}
        </TabList>
        {aside && <div className="ml-auto flex items-center gap-3">{aside}</div>}
      </div>
      {levels.map((l) => (
        <TabPanel key={l.value}>{children(l.value)}</TabPanel>
      ))}
    </Tabs>
  );
}
