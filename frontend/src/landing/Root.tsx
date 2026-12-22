import { useState } from 'react';
import App from '../App';
import Landing from './Landing';

export default function Root() {
  const [sistema, setSistema] = useState(false);
  if (sistema) return <App />;
  return <Landing onAbrir={() => { setSistema(true); window.scrollTo(0, 0); }} />;
}
