import React from 'react';
import '@testing-library/jest-dom';

import { renderWithProviders as render, testingLibrary } from '../../util/testHelpers';
import { fetchPriceHint } from '../../util/api';
import { trackPriceHintApplied, trackPriceHintWarning } from '../../analytics/plausibleEvents';

import PriceHint from './PriceHint';

jest.mock('../../util/api', () => ({
  ...jest.requireActual('../../util/api'),
  fetchPriceHint: jest.fn(),
}));
jest.mock('../../analytics/plausibleEvents', () => ({
  trackPriceHintApplied: jest.fn(),
  trackPriceHintWarning: jest.fn(),
}));

const { screen, act, fireEvent } = testingLibrary;

const HINT = { low: 500, high: 1100, recommended: 500, median: 700, basis: 'category', currency: 'AED' };

// The component keeps one answer per category for the whole visit, so every
// test asks about a category of its own.
let categoryCount = 0;
const nextCategory = () => {
  categoryCount += 1;
  return `Help_home_${categoryCount}`;
};

const flush = () => act(async () => {});

describe('PriceHint', () => {
  beforeEach(() => {
    fetchPriceHint.mockReset().mockResolvedValue({ hint: HINT });
    trackPriceHintApplied.mockReset();
    trackPriceHintWarning.mockReset();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('shows the usual range in the wizard without nagging about a fair price', async () => {
    const category = nextCategory();
    render(<PriceHint place="wizard" category={category} subcategory="Deep_clean" price="600" onApply={jest.fn()} />);
    await flush();

    expect(fetchPriceHint).toHaveBeenCalledWith({ category, subcategory: 'Deep_clean' });
    expect(screen.getByText('PriceHint.range')).toBeInTheDocument();
    expect(screen.queryByText('PriceHint.advice')).not.toBeInTheDocument();
    expect(trackPriceHintWarning).not.toHaveBeenCalled();
  });

  it('waits until typing stops before warning about a low price', async () => {
    jest.useFakeTimers();
    const category = nextCategory();
    const { rerender } = render(<PriceHint place="wizard" category={category} price="" onApply={jest.fn()} />);
    await flush();

    rerender(<PriceHint place="wizard" category={category} price="1" onApply={jest.fn()} />);
    expect(screen.queryByText('PriceHint.advice')).not.toBeInTheDocument();

    act(() => {
      jest.advanceTimersByTime(700);
    });

    expect(screen.getByText('PriceHint.advice')).toBeInTheDocument();
    expect(trackPriceHintWarning).toHaveBeenCalledWith({ place: 'wizard', category, basis: 'category' });
  });

  it('sets the recommended price on request', async () => {
    const onApply = jest.fn();
    const category = nextCategory();
    render(<PriceHint place="wizard" category={category} price="200" onApply={onApply} />);
    await flush();

    fireEvent.click(screen.getByRole('button', { name: 'PriceHint.apply' }));

    expect(onApply).toHaveBeenCalledWith(500);
    expect(trackPriceHintApplied).toHaveBeenCalledWith({ place: 'wizard', category, basis: 'category' });
  });

  it('stays silent while the category has too few offers', async () => {
    fetchPriceHint.mockResolvedValue({ hint: null });
    const { container } = render(
      <PriceHint place="wizard" category={nextCategory()} price="200" onApply={jest.fn()} />
    );
    await flush();

    expect(container).toBeEmptyDOMElement();
  });

  it('shows nothing on a task priced at or above the recommendation', async () => {
    const { container } = render(
      <PriceHint place="task" category={nextCategory()} price={500} onApply={jest.fn()} />
    );
    await flush();

    expect(container).toBeEmptyDOMElement();
  });

  it('raises the price of a silent task and confirms it', async () => {
    let finish;
    const onApply = jest.fn(() => new Promise(resolve => (finish = resolve)));
    const category = nextCategory();
    render(<PriceHint place="task" category={category} price={200} onApply={onApply} />);
    await flush();

    expect(screen.getByText('PriceHint.silentText')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'PriceHint.apply' }));
    expect(screen.getByRole('button', { name: 'PriceHint.saving' })).toBeDisabled();

    await act(async () => finish());

    expect(screen.getByText('PriceHint.applied')).toBeInTheDocument();
    expect(trackPriceHintApplied).toHaveBeenCalledWith({ place: 'task', category, basis: 'category' });
  });

  it('says so when the price could not be changed', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => {});
    const onApply = jest.fn(() => Promise.reject(new Error('403')));
    render(<PriceHint place="task" category={nextCategory()} price={200} onApply={onApply} />);
    await flush();

    fireEvent.click(screen.getByRole('button', { name: 'PriceHint.apply' }));
    await flush();

    expect(screen.getByText('PriceHint.applyFailed')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'PriceHint.apply' })).toBeEnabled();
    expect(trackPriceHintApplied).not.toHaveBeenCalled();
    console.error.mockRestore();
  });
});
