import { useEffect, useRef, useState } from 'react';
import { PRECISION_META } from '../../shared/geoCodes.js';
import type { LocationPrecision, PlaceRecord, Platform } from '../../shared/types.js';
import { api } from '../api.js';
import {
  useDialogLightDismiss,
  useFormAriaValidation,
} from '../utils/dialogHelpers.js';

const PRECISION_ORDER: LocationPrecision[] = ['city', 'county', 'state', 'country'];

interface SubmitLocationDialogProps {
  open: boolean;
  slug: string;
  requireApproval: boolean;
  onClose: () => void;
  onSubmitted: (result: { status: string; message: string }) => void;
}

export function SubmitLocationDialog({
  open,
  slug,
  requireApproval,
  onClose,
  onSubmitted,
}: SubmitLocationDialogProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const formRef = useRef<HTMLFormElement | null>(null);

  const [precision, setPrecision] = useState<LocationPrecision>('city');
  const [query, setQuery] = useState('');
  const [suggestions, setSuggestions] = useState<PlaceRecord[]>([]);
  const [searching, setSearching] = useState(false);
  const [selectedPlace, setSelectedPlace] = useState<PlaceRecord | null>(null);

  const [manualMode, setManualMode] = useState(false);
  const [city, setCity] = useState('');
  const [county, setCounty] = useState('');
  const [state, setState] = useState('');
  const [country, setCountry] = useState('');

  const [viewerName, setViewerName] = useState('');
  const [platform, setPlatform] = useState<Platform>('twitch');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  useDialogLightDismiss(dialogRef, onClose);
  useFormAriaValidation(formRef);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      setErrorMsg('');
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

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
    setPrecision('city');
    setQuery('');
    setSuggestions([]);
    setSelectedPlace(null);
    setManualMode(false);
    setCity('');
    setCounty('');
    setState('');
    setCountry('');
    setViewerName('');
    setErrorMsg('');
    onClose();
  };

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setErrorMsg('');

    if (!manualMode && !selectedPlace) {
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

      const payload: {
        viewerName: string;
        platform: Platform;
        precision: LocationPrecision;
        city?: string;
        county?: string;
        state?: string;
        country?: string;
      } = {
        viewerName: viewerName.trim(),
        platform,
        precision,
      };

      if (precision === 'country') {
        payload.country = parts[0];
      } else if (precision === 'state') {
        payload.state = parts[0];
        payload.country = parts[1];
      } else if (precision === 'county') {
        payload.county = parts[0];
        payload.state = parts.length >= 3 ? parts[1] : '';
        payload.country = parts.length >= 3 ? parts[2] : parts[1];
      } else {
        payload.city = parts[0];
        payload.state = parts.length >= 3 ? parts[1] : '';
        payload.country = parts.length >= 3 ? parts[2] : parts[1];
      }

      setSubmitting(true);
      try {
        const res = await api.submitLocation(slug, payload);
        onSubmitted({ status: res.status, message: res.message });
        resetAndClose();
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Submission failed');
      } finally {
        setSubmitting(false);
      }
      return;
    }

    setSubmitting(true);
    try {
      const res = await api.submitLocation(
        slug,
        selectedPlace && !manualMode
          ? {
              viewerName: viewerName.trim(),
              platform,
              precision,
              place: selectedPlace,
            }
          : {
              viewerName: viewerName.trim(),
              platform,
              precision,
              city: city.trim(),
              county: county.trim(),
              state: state.trim(),
              country: country.trim(),
            },
      );
      onSubmitted({ status: res.status, message: res.message });
      resetAndClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Submission failed');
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
        <h1 id="submit-pin-title">Drop Your Pin on the Map</h1>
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
              ? 'Pins go to a quick streamer/mod approval queue before appearing on stream.'
              : 'Approved pins appear on the live map right away.'}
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
              Location Detail Level (Privacy Choice)
            </legend>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
                gap: '0.4rem',
              }}
            >
              {PRECISION_ORDER.map((level) => {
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
                  <span id="manual-city-hint" className="hint">
                    Required
                  </span>
                  <input
                    id="manual-city"
                    className="input"
                    type="text"
                    required
                    maxLength={80}
                    aria-describedby="manual-city-hint"
                    data-error="manual-city-error"
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                  />
                  <div id="manual-city-error" className="error-msg">
                    <span role="img" aria-label="Error">
                      !
                    </span>{' '}
                    Enter a city or town name.
                  </div>
                </div>
              )}

              {precision === 'county' && (
                <div className="field">
                  <label htmlFor="manual-county">
                    County / Parish / Borough / District
                  </label>
                  <span id="manual-county-hint" className="hint">
                    Required (e.g. King County, Cook County, Cornwall, Peel Region)
                  </span>
                  <input
                    id="manual-county"
                    className="input"
                    type="text"
                    required
                    maxLength={80}
                    aria-describedby="manual-county-hint"
                    data-error="manual-county-error"
                    value={county}
                    onChange={(e) => setCounty(e.target.value)}
                  />
                  <div id="manual-county-error" className="error-msg">
                    <span role="img" aria-label="Error">
                      !
                    </span>{' '}
                    Enter a county, parish, borough, or district name.
                  </div>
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
                <span id="manual-country-hint" className="hint">
                  Required (e.g. United States, Canada, UK, Japan)
                </span>
                <input
                  id="manual-country"
                  className="input"
                  type="text"
                  required
                  maxLength={80}
                  aria-describedby="manual-country-hint"
                  data-error="manual-country-error"
                  value={country}
                  onChange={(e) => setCountry(e.target.value)}
                />
                <div id="manual-country-error" className="error-msg">
                  <span role="img" aria-label="Error">
                    !
                  </span>{' '}
                  Enter a country name.
                </div>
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

          <div className="field">
            <label htmlFor="viewer-name">Your Name or Handle (optional)</label>
            <span id="viewer-name-hint" className="hint">
              Leave blank to appear anonymously.
            </span>
            <input
              id="viewer-name"
              className="input"
              type="text"
              maxLength={48}
              aria-describedby="viewer-name-hint"
              placeholder="e.g. cozy_frog"
              value={viewerName}
              onChange={(e) => setViewerName(e.target.value)}
            />
          </div>

          <div className="field">
            <label htmlFor="viewer-platform">Where do you watch? (optional)</label>
            <select
              id="viewer-platform"
              className="select"
              value={platform}
              onChange={(e) => setPlatform(e.target.value as Platform)}
            >
              <option value="twitch">Twitch</option>
              <option value="youtube">YouTube</option>
              <option value="tiktok">TikTok</option>
              <option value="kick">Kick</option>
              <option value="other">Other</option>
            </select>
          </div>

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

        <div className="dialog-footer">
          <button type="button" className="btn" onClick={resetAndClose}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary" disabled={submitting}>
            {submitting ? 'Submitting...' : 'Submit Pin'}
          </button>
        </div>
      </form>
    </dialog>
  );
}
