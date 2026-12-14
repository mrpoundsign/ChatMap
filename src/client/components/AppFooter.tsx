export const GITHUB_REPO_URL = 'https://github.com/mrpoundsign/ChatMap';
export const GITHUB_DOCS_URL = 'https://github.com/mrpoundsign/ChatMap#readme';
export const GITHUB_ISSUES_URL = 'https://github.com/mrpoundsign/ChatMap/issues';

interface AppFooterProps {
  onNavigate: (path: string) => void;
}

export function AppFooter({ onNavigate }: AppFooterProps) {
  return (
    <footer
      className="no-print"
      style={{
        borderTop: '1px solid var(--border-color)',
        padding: '0.85rem 1.25rem',
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        flexWrap: 'wrap',
        gap: '0.75rem',
        fontSize: '0.85rem',
        color: 'var(--text-muted)',
      }}
    >
      <span>ChatMap &middot; Open-Source Viewer Map (MIT)</span>
      <nav aria-label="Footer links" style={{ display: 'flex', gap: '1rem', flexWrap: 'wrap' }}>
        <a
          href="/terms"
          onClick={(e) => {
            e.preventDefault();
            onNavigate('/terms');
          }}
        >
          Terms &amp; Privacy
        </a>
        <a href={GITHUB_DOCS_URL} target="_blank" rel="noreferrer">
          Docs
        </a>
        <a href={GITHUB_ISSUES_URL} target="_blank" rel="noreferrer">
          Report an Issue
        </a>
      </nav>
    </footer>
  );
}
