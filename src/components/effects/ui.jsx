// BUG-WEB-EFFECTS-VIEW-DESIGN-LANGUAGE-1: the host app supplies its own Button, Input and Checkbox through the
// `components` prop of DecisionEffects. Without it the package draws plain native controls (its own CSS).
import { createContext, useContext } from 'react';

// `variant` is the host's vocabulary: default (filled), outline, ghost, destructive. Native controls ignore it.
const NativeButton = ({ variant, size, ...props }) => <button {...props} />;
const NativeInput = props => <input {...props} />;
const NativeCheckbox = props => <input type="checkbox" {...props} />;

export const NATIVE_UI = { Button: NativeButton, Input: NativeInput, Checkbox: NativeCheckbox, host: false };
const Ui = createContext(NATIVE_UI);

export function EffectsUiProvider({ components, children }) {
  const value = components ? { ...NATIVE_UI, ...components, host: true } : NATIVE_UI;
  return <Ui.Provider value={value}>{children}</Ui.Provider>;
}

function host(name) {
  const Control = props => {
    const ui = useContext(Ui);
    const Component = ui[name];
    return <Component {...(ui.host ? { 'data-host-ui': '' } : {})} {...props} />;
  };
  Control.displayName = 'Effects' + name;
  return Control;
}

/** Stable components that draw the host's control when one was given; `data-host-ui` switches the package's button CSS off. */
export const Button = host('Button');
export const Input = host('Input');
export const Checkbox = host('Checkbox');

/** Content the host drew itself (the `proposal` slot): the package's own control CSS skips everything inside it. */
export function HostSlot({ children }) {
  return children ? <div className="de-host-slot">{children}</div> : null;
}

/** Card heading. A host page that already shows "Decision effects" as its page title passes `heading={null}`;
 *  the summary line then becomes the card title. */
export function EffectsHeading({ heading = 'Decision effects', children }) {
  if (heading) return <div><h2>{heading}</h2>{children && <p>{children}</p>}</div>;
  return <div>{children && <h2>{children}</h2>}</div>;
}
