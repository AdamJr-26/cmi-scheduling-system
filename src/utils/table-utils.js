/**
 * react-table v7 prop getters (getRowProps, getCellProps, ...) include a `key`.
 * React 19 warns when `key` is spread into JSX, and our tables already pass
 * their own `key`, so drop it from the spread props.
 */
export function withoutKey(props) {
  const { key, ...rest } = props;
  return rest;
}
