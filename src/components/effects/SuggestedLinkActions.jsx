import { Button } from './ui';
import { useState } from 'react';

export default function SuggestedLinkActions({ source, target, actions }) {
  const [choice, setChoice] = useState(null);
  const apply = choice === 'confirm' ? actions.onConfirmLink : actions.onRemoveLink;
  function save() {
    if (apply) apply(source, target);
    setChoice(null);
  }
  if (choice && apply) return <div>
    <p>{choice === 'confirm' ? 'Saving confirms this dependency.' : 'Saving removes this dependency.'}</p>
    <Button onClick={save}>Save link change</Button>
    <Button variant="outline" onClick={() => setChoice(null)}>Discard link change</Button>
  </div>;
  return <div className="de-actions">
    {actions.onConfirmLink && <Button variant="outline" onClick={() => setChoice('confirm')}>Confirm</Button>}
    {actions.onRemoveLink && <Button variant="outline" onClick={() => setChoice('remove')}>Remove</Button>}
  </div>;
}
