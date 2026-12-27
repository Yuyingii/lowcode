import { useEffect, useState } from 'react';
import EditorPage from './editor/EditorPage';
import PageList from './pages/PageList';

export default function App() {
  const [hash, setHash] = useState(window.location.hash);

  useEffect(() => {
    const onHashChange = () => setHash(window.location.hash);
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  const match = /^#\/editor\/([^/?#]+)/.exec(hash);
  if (match) {
    const pageId = decodeURIComponent(match[1]);
    return (
      <EditorPage
        key={pageId}
        pageId={pageId}
        onBack={() => {
          window.location.hash = '';
        }}
      />
    );
  }
  return <PageList />;
}
