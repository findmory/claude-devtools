/**
 * Anchor for external links in rendered markdown. Never navigates the app
 * window; opens through useOpenLink (the repo's Chrome profile, or the picker).
 */

import { useOpenLink } from '@renderer/hooks/useOpenLink';

type ExternalLinkProps = React.AnchorHTMLAttributes<HTMLAnchorElement>;

export const ExternalLink = ({
  href,
  children,
  onClick: _onClick,
  ...rest
}: Readonly<ExternalLinkProps>): React.JSX.Element => {
  const openLink = useOpenLink();
  return (
    <a
      href={href}
      {...rest}
      onClick={(e) => {
        e.preventDefault();
        if (href) openLink(href, e);
      }}
    >
      {children}
    </a>
  );
};
