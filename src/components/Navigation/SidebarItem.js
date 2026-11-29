import Link from 'next/link';
import { useRouter } from 'next/router';
import useNavStore from '@/stores/useNavStore';
import classNames from 'classnames';

export default function SidebarItem({ outlinedIcon, filledIcon, link, name }) {
  const { isMinimized } = useNavStore();
  const router = useRouter();
  // the page itself, without ?query (also matches the pre-built page)
  const currentRoute = router.pathname;
  const parentPath = router.pathname.replace(/\/[^\/]+$/, ''); // parentPath = '/parent'
  return (
    <li className="relative">
      <Link
        href={link}
        // className={`flex items-center gap-4 overflow-hidden rounded-lg font-display
        //   ${
        //     currentRoute == link
        //       ? "bg-primary-100 font-semibold text-primary-900"
        //       : "hover:bg-gray-100"
        //   }`}
        className={classNames(
          'group flex items-center gap-4 overflow-hidden rounded-lg font-display transition-colors duration-200',
          {
            'bg-primary-100 font-semibold text-primary-900 hover:bg-primary-100':
              currentRoute == link || parentPath == link,
            'hover:bg-gray-100': currentRoute !== link || parentPath !== link,
          }
        )}
      >
        {/* icon */}
        <div
          className={classNames(
            'flex items-center justify-center rounded-lg p-4 transition-transform duration-200 group-hover:scale-110 group-active:scale-95',
            {
              'bg-gradient-to-br from-primary-600 to-primary-900 text-white':
                currentRoute == link || parentPath == link,
            }
          )}
        >
          {filledIcon && outlinedIcon
            ? currentRoute == link || parentPath == link
              ? filledIcon
              : outlinedIcon
            : outlinedIcon || filledIcon}
        </div>
        {/* link name */}
        <p className={classNames('mr-4', { 'block md:hidden': isMinimized })}>
          {name}
        </p>
      </Link>
    </li>
  );
}
