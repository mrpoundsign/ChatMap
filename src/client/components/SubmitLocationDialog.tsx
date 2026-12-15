import { useEffect, useMemo, useRef, useState } from 'react';
import {
  PRECISION_META,
  allowedPrecisions,
  clampPrecision,
} from '../../shared/geoCodes.js';
import type {
  AuthProvider,
  LocationPrecision,
  PlaceRecord,
  Platform,
  ViewerHandleEntry,
  ViewerRegistrationInfo,
  ViewerVisibility,
} from '../../shared/types.js';
import { api } from '../api.js';
import {
  useDialogLightDismiss,
  useFormAriaValidation,
} from '../utils/dialogHelpers.js';

const HANDLE_PLATFORMS: ReadonlyArray<{ id: AuthProvider; label: string; placeholder: string }> = [
  { id: 'twitch', label: 'Twitch', placeholder: 'twitch_username' },
  { id: 'kick', label: 'Kick', placeholder: 'kick_username' },
  { id: 'youtube', label: 'YouTube', placeholder: 'youtube_handle' },
  { id: 'tiktok', label: 'TikTok', placeholder: 'tiktok_handle' },
];

const VISIBILITY_OPTIONS: ReadonlyArray<{
  id: ViewerVisibility;
  title: string;
  desc: string;
}> = [
  {
    id: 'anonymous',
    title: 'Remain anonymous (Default)',
    desc: 'Only your general geographic region is stored and displayed. Website check-in only.',
  },
  {
    id: 'private',
    title: 'Share my username privately',
    desc: 'Streamer & mods see your handle(s) and you can use !checkin in chat, without appearing publicly.',
  },
  {
    id: 'public',
    title: 'Recognize me publicly',
    desc: 'Your display name may appear on the community map and live stream overlays.',
  },
];

interface SubmitLocationDialogProps {
  open: boolean;
  slug: string;
  maxPrecision: LocationPrecision;
  requireApproval: boolean;
  liveSessionActive: boolean;
  existingRegistration?: ViewerRegistrationInfo | null;
  viewerToken?: string | null;
  onClose: () => void;
  onSubmitted: (result: {
    status: string;
    message: string;
    viewerToken?: string;
  }) => void;
  onDeleted?: () => void;
}

export function SubmitLocationDialog({
  open,
  slug,
  maxPrecision,
  requireApproval,
  liveSessionActive,
  existingRegistration = null,
  viewerToken = null,
  onClose,
  onSubmitted,
  onDeleted,
}: SubmitLocationDialogProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const formRef = useRef<HTMLFormElement | null>(null);

  const availablePrecisions = useMemo(
    () => allowedPrecisions(maxPrecision),
    [maxPrecision],
  );
  const defaultPrecision = useMemo(
    () =>
      existingRegistration
        ? clampPrecision(existingRegistration.place.precision, maxPrecision)
        : maxPrecision,
    [existingRegistration, maxPrecision],
  );

  const [precision, setPrecision] = useState<LocationPrecision>(defaultPrecision);
  const [query, setQuery] = useState('');
  const [suggestions, setSuggestions] = useState<PlaceRecord[]>([]);
  const [searching, setSearching] = useState(false);
  const [selectedPlace, setSelectedPlace] = useState<PlaceRecord | null>(null);

  const [manualMode, setManualMode] = useState(false);
  const [city, setCity] = useState('');
  const [county, setCounty] = useState('');
  const [state, setState] = useState('');
  const [country, setCountry] = useState('');

  const [visibility, setVisibility] = useState<ViewerVisibility>('anonymous');
  const [viewerName, setViewerName] = useState('');
  const [primaryPlatform, setPrimaryPlatform] = useState<Platform>('twitch');
  const [handleInputs, setHandleInputs] = useState<Record<AuthProvider, string>>({
    twitch: '',
    kick: '',
    youtube: '',
    tiktok: '',
  });
  const [autoCheckin, setAutoCheckin] = useState(false);
  const [checkInNow, setCheckInNow] = useState(true);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const isEditing = Boolean(existingRegistration && viewerToken);

  useDialogLightDismiss(dialogRef, onClose);
  useFormAriaValidation(formRef);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      setErrorMsg('');
      setConfirmDelete(false);
      if (existingRegistration) {
        const clamped = clampPrecision(
          existingRegistration.place.precision,
          maxPrecision,
        );
        setPrecision(clamped);
        setSelectedPlace(existingRegistration.place);
        setQuery(existingRegistration.place.displayLabel);
        setManualMode(false);
        setCity(existingRegistration.place.city);
        setCounty(existingRegistration.place.county);
        setState(existingRegistration.place.state);
        setCountry(existingRegistration.place.country);
        setVisibility(existingRegistration.visibility);
        setViewerName(existingRegistration.viewerName);
        setPrimaryPlatform(existingRegistration.platform);
        const nextHandles: Record<AuthProvider, string> = {
          twitch: '',
          kick: '',
          youtube: '',
          tiktok: '',
        };
        for (const h of existingRegistration.handles) {
          nextHandles[h.platform] = h.handle;
        }
        setHandleInputs(nextHandles);
        setAutoCheckin(existingRegistration.autoCheckin);
      } else {
        setPrecision(maxPrecision);
        setSelectedPlace(null);
        setQuery('');
        setManualMode(false);
        setCity('');
        setCounty('');
        setState('');
        setCountry('');
        setVisibility('anonymous');
        setViewerName('');
        setPrimaryPlatform('twitch');
        setHandleInputs({ twitch: '', kick: '', youtube: '', tiktok: '' });
        setAutoCheckin(false);
        setCheckInNow(true);
      }
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open, existingRegistration, maxPrecision]);

  useEffect(() => {
    if (manualMode || selectedPlace || query.trim().length < 2) {
      setSuggestions([]);
      return;
    }
    const timer = setTimeout(async () => {
      setSearching(true);
      try {
        const res = await api.geocode(query.trim(), precision);
        setSuggestions(res.results);
      } catch {
        setSuggestions([]);
      } finally {
        setSearching(false);
      }
    }, 260);
    return () => clearTimeout(timer);
  }, [query, precision, manualMode, selectedPlace]);

  const handlePrecisionChange = (next: LocationPrecision) => {
    setPrecision(next);
    setSelectedPlace(null);
    setQuery('');
    setSuggestions([]);
    setCity('');
    setCounty('');
    setState('');
    setCountry('');
    setErrorMsg('');
  };

  const resetAndClose = () => {
    setConfirmDelete(false);
    setErrorMsg('');
    onClose();
  };

  const collectHandles = (): ViewerHandleEntry[] => {
    const out: ViewerHandleEntry[] = [];
    for (const p of HANDLE_PLATFORMS) {
      const cleaned = handleInputs[p.id].trim().replace(/^@/, '');
      if (cleaned.length >= 2) {
        out.push({ platform: p.id, handle: cleaned });
      }
    }
    return out;
  };

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setErrorMsg('');

    let locationPayload: {
      precision: LocationPrecision;
      place?: PlaceRecord;
      city?: string;
      county?: string;
      state?: string;
      country?: string;
    };

    if (!manualMode && selectedPlace) {
      locationPayload = {
        precision,
        place: selectedPlace,
      };
    } else if (!manualMode) {
      const parts = query
        .split(',')
        .map((p) => p.trim())
        .filter(Boolean);
      const minParts = precision === 'country' ? 1 : 2;
      if (parts.length < minParts) {
        setErrorMsg(
          'Please pick a location from the suggestions, or switch to manual entry below.',
        );
        return;
      }
      locationPayload = { precision };
      if (precision === 'country') {
        locationPayload.country = parts[0];
      } else if (precision === 'state') {
        locationPayload.state = parts[0];
        locationPayload.country = parts[1];
      } else if (precision === 'county') {
        locationPayload.county = parts[0];
        locationPayload.state = parts.length >= 3 ? parts[1] : '';
        locationPayload.country = parts.length >= 3 ? parts[2] : parts[1];
      } else {
        locationPayload.city = parts[0];
        locationPayload.state = parts.length >= 3 ? parts[1] : '';
        locationPayload.country = parts.length >= 3 ? parts[2] : parts[1];
      }
    } else {
      locationPayload = {
        precision,
        city: city.trim(),
        county: county.trim(),
        state: state.trim(),
        country: country.trim(),
      };
    }

    const handles = visibility === 'anonymous' ? [] : collectHandles();
    const resolvedPlatform: Platform =
      visibility === 'anonymous'
        ? primaryPlatform
        : handles[0]?.platform ?? primaryPlatform;

    if (visibility === 'public' && !viewerName.trim() && handles.length === 0) {
      setErrorMsg(
        'Enter a display name or at least one platform username if choosing public recognition (or select Anonymous / Private).',
      );
      return;
    }

    setSubmitting(true);
    try {
      if (isEditing && viewerToken) {
        const res = await api.updateMyRegistration(slug, viewerToken, {
          ...locationPayload,
          visibility,
          viewerName: visibility === 'anonymous' ? '' : viewerName.trim(),
          platform: resolvedPlatform,
          handles,
          autoCheckin: visibility === 'anonymous' ? false : autoCheckin,
        });
        onSubmitted({ status: res.registration.status, message: res.message });
      } else {
        const res = await api.submitLocation(slug, {
          ...locationPayload,
          visibility,
          viewerName: visibility === 'anonymous' ? '' : viewerName.trim(),
          platform: resolvedPlatform,
          handles,
          autoCheckin: visibility === 'anonymous' ? false : autoCheckin,
          checkInNow: liveSessionActive ? checkInNow : false,
        });
        onSubmitted({
          status: res.status,
          message: res.message,
          viewerToken: res.viewerToken,
        });
      }
      resetAndClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Submission failed');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async () => {
    if (!viewerToken) return;
    setSubmitting(true);
    setErrorMsg('');
    try {
      await api.deleteMyRegistration(slug, viewerToken);
      onDeleted?.();
      resetAndClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to delete registration');
    } finally {
      setSubmitting(false);
    }
  };

  const meta = PRECISION_META[precision];

  return (
    <dialog
      ref={dialogRef}
      className="chatmap-dialog"
      aria-labelledby="submit-pin-title"
      {...({ closedby: 'any' } as Record<string, string>)}
    >
      <div className="dialog-header">
        <h1 id="submit-pin-title">
          {isEditing ? 'Update Your Map Registration' : 'Put Yourself on the Map'}
        </h1>
        <button
          type="button"
          className="btn btn-sm"
          onClick={resetAndClose}
          aria-label="Close dialog"
        >
          Close
        </button>
      </div>

      <form ref={formRef} onSubmit={handleSubmit}>
        <div className="dialog-body">
          <div className="alert">
            {requireApproval
              ? 'Anonymous & private entries appear immediately. Public usernames go through a quick mod check first.'
              : 'Your location appears on the community map right away.'}
          </div>

          {availablePrecisions.length > 1 && (
            <fieldset
              style={{
                border: '1px solid var(--border-color)',
                borderRadius: '0.6rem',
                padding: '0.65rem 0.75rem',
                margin: 0,
                display: 'grid',
                gap: '0.45rem',
              }}
            >
              <legend style={{ fontWeight: 700, fontSize: '0.88rem', padding: '0 0.3rem' }}>
                Location Detail Level
              </legend>
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
                  gap: '0.4rem',
                }}
              >
                {availablePrecisions.map((level) => {
                  const info = PRECISION_META[level];
                  const active = precision === level;
                  return (
                    <button
                      key={level}
                      type="button"
                      aria-pressed={active}
                      className={`btn btn-sm${active ? ' btn-primary' : ''}`}
                      style={{
                        flexDirection: 'column',
                        alignItems: 'flex-start',
                        textAlign: 'left',
                        gap: '0.1rem',
                        padding: '0.45rem 0.6rem',
                      }}
                      onClick={() => handlePrecisionChange(level)}
                    >
                      <span>{info.title}</span>
                      <span
                        style={{
                          fontSize: '0.72rem',
                          fontWeight: 400,
                          opacity: active ? 0.9 : 0.75,
                        }}
                      >
                        {info.equivalents}
                      </span>
                    </button>
                  );
                })}
              </div>
            </fieldset>
          )}

          {!manualMode ? (
            <div className="field">
              <label htmlFor="city-search">{meta.title}</label>
              <span id="city-search-hint" className="hint">
                {meta.searchHint}
              </span>
              <input
                id="city-search"
                className="input"
                type="text"
                required={!selectedPlace}
                autoFocus
                aria-describedby="city-search-hint"
                data-error="city-search-error"
                placeholder={meta.searchPlaceholder}
                value={selectedPlace ? selectedPlace.displayLabel : query}
                onChange={(e) => {
                  setSelectedPlace(null);
                  setQuery(e.target.value);
                }}
              />
              <div id="city-search-error" className="error-msg">
                <span role="img" aria-label="Error">
                  !
                </span>{' '}
                Pick a location from suggestions or switch to manual entry below.
              </div>

              {selectedPlace && (
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.5rem',
                    marginTop: '0.25rem',
                    flexWrap: 'wrap',
                  }}
                >
                  <span className="badge badge-success">
                    Selected ({meta.shortLabel}): {selectedPlace.displayLabel}
                  </span>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => {
                      setSelectedPlace(null);
                      setQuery('');
                    }}
                  >
                    Change
                  </button>
                </div>
              )}

              {searching && <span className="hint">Searching places...</span>}

              {suggestions.length > 0 && !selectedPlace && (
                <ul
                  className="autocomplete-list"
                  role="listbox"
                  aria-label="Location suggestions"
                >
                  {suggestions.map((item) => (
                    <li key={item.placeKey}>
                      <button
                        type="button"
                        className="autocomplete-item"
                        onClick={() => {
                          setSelectedPlace(item);
                          setSuggestions([]);
                        }}
                      >
                        <span>{item.displayLabel}</span>
                        <span className="hint">
                          {item.countryCode || item.country}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ) : (
            <>
              {precision === 'city' && (
                <div className="field">
                  <label htmlFor="manual-city">City / Town / Municipality</label>
                  <input
                    id="manual-city"
                    className="input"
                    type="text"
                    required
                    maxLength={80}
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                  />
                </div>
              )}

              {precision === 'county' && (
                <div className="field">
                  <label htmlFor="manual-county">
                    County / Parish / Borough / District
                  </label>
                  <input
                    id="manual-county"
                    className="input"
                    type="text"
                    required
                    maxLength={80}
                    value={county}
                    onChange={(e) => setCounty(e.target.value)}
                  />
                </div>
              )}

              {precision !== 'country' && (
                <div className="field">
                  <label htmlFor="manual-state">
                    State / Province / Prefecture / Region
                    {precision === 'state' ? '' : ' (optional)'}
                  </label>
                  <input
                    id="manual-state"
                    className="input"
                    type="text"
                    required={precision === 'state'}
                    maxLength={80}
                    value={state}
                    onChange={(e) => setState(e.target.value)}
                  />
                </div>
              )}

              <div className="field">
                <label htmlFor="manual-country">Country / Nation</label>
                <input
                  id="manual-country"
                  className="input"
                  type="text"
                  required
                  maxLength={80}
                  value={country}
                  onChange={(e) => setCountry(e.target.value)}
                />
              </div>
            </>
          )}

          <div>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => {
                setManualMode((v) => !v);
                setSelectedPlace(null);
              }}
            >
              {manualMode
                ? 'Use quick location search instead'
                : "Can't find it? Enter fields manually"}
            </button>
          </div>

          <fieldset
            style={{
              border: '1px solid var(--border-color)',
              borderRadius: '0.6rem',
              padding: '0.65rem 0.75rem',
              margin: 0,
              display: 'grid',
              gap: '0.45rem',
            }}
          >
            <legend style={{ fontWeight: 700, fontSize: '0.88rem', padding: '0 0.3rem' }}>
              How would you like to appear?
            </legend>
            {VISIBILITY_OPTIONS.map((opt) => (
              <label
                key={opt.id}
                style={{
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: '0.5rem',
                  padding: '0.4rem 0.45rem',
                  borderRadius: '0.45rem',
                  background:
                    visibility === opt.id ? 'var(--bg-elevated)' : 'transparent',
                  cursor: 'pointer',
                }}
              >
                <input
                  type="radio"
                  name="viewer-visibility"
                  checked={visibility === opt.id}
                  onChange={() => setVisibility(opt.id)}
                  style={{ marginTop: '0.25rem' }}
                />
                <span>
                  <strong style={{ display: 'block', fontSize: '0.88rem' }}>
                    {opt.title}
                  </strong>
                  <span className="hint">{opt.desc}</span>
                </span>
              </label>
            ))}
          </fieldset>

          {visibility === 'anonymous' ? (
            <div className="field">
              <label htmlFor="anon-platform">Where do you mainly watch? (optional)</label>
              <select
                id="anon-platform"
                className="select"
                value={primaryPlatform}
                onChange={(e) => setPrimaryPlatform(e.target.value as Platform)}
              >
                <option value="other">Prefer not to say / Multiple</option>
                <option value="twitch">Twitch</option>
                <option value="kick">Kick</option>
                <option value="youtube">YouTube</option>
                <option value="tiktok">TikTok</option>
              </select>
            </div>
          ) : (
            <div
              style={{
                display: 'grid',
                gap: '0.65rem',
                padding: '0.65rem 0.75rem',
                border: '1px solid var(--border-color)',
                borderRadius: '0.6rem',
              }}
            >
              <div className="field">
                <label htmlFor="viewer-name">Display Name (optional)</label>
                <input
                  id="viewer-name"
                  className="input"
                  type="text"
                  maxLength={48}
                  placeholder="How should we greet you?"
                  value={viewerName}
                  onChange={(e) => setViewerName(e.target.value)}
                />
              </div>

              <div>
                <strong style={{ fontSize: '0.86rem' }}>
                  Your Chat Usernames (add all platforms you watch on)
                </strong>
                <span className="hint" style={{ marginBottom: '0.4rem' }}>
                  Lets <code>!checkin</code> recognize you on any platform without counting you
                  twice. Your location is never announced in chat.
                </span>
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
                    gap: '0.45rem',
                  }}
                >
                  {HANDLE_PLATFORMS.map((p) => (
                    <div key={p.id} className="field">
                      <label htmlFor={`handle-${p.id}`} style={{ fontSize: '0.8rem' }}>
                        {p.label}
                      </label>
                      <input
                        id={`handle-${p.id}`}
                        className="input"
                        type="text"
                        maxLength={40}
                        placeholder={p.placeholder}
                        value={handleInputs[p.id]}
                        onChange={(e) =>
                          setHandleInputs((prev) => ({
                            ...prev,
                            [p.id]: e.target.value,
                          }))
                        }
                      />
                    </div>
                  ))}
                </div>
              </div>

              <label className="color-row">
                <span style={{ fontSize: '0.86rem' }}>
                  Opt in to automatic check-in when I first chat during a live stream
                </span>
                <input
                  type="checkbox"
                  checked={autoCheckin}
                  onChange={(e) => setAutoCheckin(e.target.checked)}
                />
              </label>
            </div>
          )}

          {!isEditing && liveSessionActive && (
            <label className="color-row">
              <span style={{ fontSize: '0.88rem', fontWeight: 600 }}>
                Check me in to today&apos;s live stream right now
              </span>
              <input
                type="checkbox"
                checked={checkInNow}
                onChange={(e) => setCheckInNow(e.target.checked)}
              />
            </label>
          )}

          {errorMsg && (
            <div className="alert alert-error" role="alert">
              {errorMsg}
            </div>
          )}

          <p className="hint" style={{ margin: 0 }}>
            Never enter a street address. By submitting, you agree to the{' '}
            <a href="/terms" target="_blank" rel="noreferrer">
              Terms &amp; Privacy Notice
            </a>
            .
          </p>
        </div>

        <div
          className="dialog-footer"
          style={{ justifyContent: isEditing ? 'space-between' : 'flex-end', flexWrap: 'wrap' }}
        >
          {isEditing && (
            <div>
              {!confirmDelete ? (
                <button
                  type="button"
                  className="btn btn-sm btn-danger"
                  disabled={submitting}
                  onClick={() => setConfirmDelete(true)}
                >
                  Delete My Registration
                </button>
              ) : (
                <div style={{ display: 'flex', gap: '0.35rem', alignItems: 'center' }}>
                  <button
                    type="button"
                    className="btn btn-sm btn-danger"
                    disabled={submitting}
                    onClick={handleDelete}
                  >
                    Confirm Remove
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => setConfirmDelete(false)}
                  >
                    Keep
                  </button>
                </div>
              )}
            </div>
          )}

          <div style={{ display: 'flex', gap: '0.6rem' }}>
            <button type="button" className="btn" onClick={resetAndClose}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" disabled={submitting}>
              {submitting
                ? 'Saving...'
                : isEditing
                  ? 'Save Changes'
                  : 'Add Me to the Map'}
            </button>
          </div>
        </div>
      </form>
    </dialog>
  );
}
