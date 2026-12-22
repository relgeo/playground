import type { RelGeoDocument } from '@relgeo/core';
import { getProfileOverrides, type ParameterOverrides } from '../../parameter-controls';

interface ProfilesCardProps {
  doc: RelGeoDocument | null | undefined;
  selectedProfile: string | null;
  setSelectedProfile: (name: string | null) => void;
  setParamOverrides: (overrides: ParameterOverrides) => void;
}

export function ProfilesCard({
  doc,
  selectedProfile,
  setSelectedProfile,
  setParamOverrides,
}: ProfilesCardProps) {
  if (!doc?.profiles || Object.keys(doc.profiles).length === 0) return null;

  const handleSelect = (name: string | null, overrides: ParameterOverrides = {}) => {
    setSelectedProfile(name);
    setParamOverrides(overrides);
  };

  return (
    <div className="profiles-list">
      <div className="profiles-description">
        Interactive presets for swapping many parameter override values at once in the Playground.
      </div>
      <div className="profiles-actions">
        <button
          type="button"
          className={`profile-item ${selectedProfile === null ? 'active' : ''}`}
          onClick={() => handleSelect(null, {})}
          aria-pressed={selectedProfile === null}
        >
          Default
        </button>
        {Object.entries(doc.profiles).map(([name, profile]) => {
          return (
            <button
              key={name}
              type="button"
              className={`profile-item ${selectedProfile === name ? 'active' : ''}`}
              onClick={() => handleSelect(name, getProfileOverrides(profile))}
              aria-pressed={selectedProfile === name}
            >
              {name}
            </button>
          );
        })}
      </div>
    </div>
  );
}
