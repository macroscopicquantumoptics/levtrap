"use client";

import type { ShowOptions } from "./TopBar.tsx";
import { Icon } from "./ui/Icon.tsx";
import { Menu, MenuHeading, MenuItem, MenuRule } from "./ui/Menu.tsx";
import styles from "./ShowMenu.module.css";

/**
 * What the scene shows: labels, grid and the 3D overlays. It sits in the
 * scene's view island beside Fit, Along and Side (#204), so everything about
 * the view is in one place and undo and redo stand on their own.
 */
export function ShowMenu({ show, onShow }: { show: ShowOptions; onShow(show: ShowOptions): void }) {
  return (
    <Menu
      label="Show"
      align="end"
      button={(p) => (
        <button type="button" className={styles.button} data-testid="show-menu" title="What the scene shows" {...p}>
          <Icon name="eye" />
          <span>Show</span>
        </button>
      )}
    >
      {() => (
        <>
          <MenuItem title="Labels" note="Name every part beside it" checked={show.labels} onSelect={() => onShow({ ...show, labels: !show.labels })} testId="show-labels" />
          <MenuItem title="Grid" checked={show.grid} onSelect={() => onShow({ ...show, grid: !show.grid })} testId="show-grid" />
          <MenuRule />
          <MenuHeading>In the 3D scene</MenuHeading>
          <MenuItem title="Trap axes" note="The eigen-axes through the equilibrium" checked={show.axes} onSelect={() => onShow({ ...show, axes: !show.axes })} testId="show-axes" />
          <MenuItem
            title="Force arrows"
            note="Each field's force on the particle, log length"
            checked={show.forces}
            onSelect={() => onShow({ ...show, forces: !show.forces })}
            testId="show-forces"
          />
          <MenuItem
            title="Radiation pattern"
            note="Where the particle scatters the light, as a surface about it"
            checked={show.pattern}
            onSelect={() => onShow({ ...show, pattern: !show.pattern })}
            testId="show-pattern"
          />
          <MenuItem
            title="To scale"
            note="The particle at its true size, the ideal lens left out"
            checked={show.toScale}
            onSelect={() => onShow({ ...show, toScale: !show.toScale })}
            testId="show-to-scale"
          />
          <MenuItem
            title="Intensity slice"
            note="The light on the plane through the trap that faces you"
            checked={show.slice}
            onSelect={() => onShow({ ...show, slice: !show.slice })}
            testId="show-slice"
          />
          <MenuItem
            title="Traced rays"
            note="Through a real lens (Lens → Asphere)"
            checked={show.rays}
            onSelect={() => onShow({ ...show, rays: !show.rays })}
            testId="show-rays"
          />
        </>
      )}
    </Menu>
  );
}
