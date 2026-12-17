import React from 'react';
import '@testing-library/jest-dom';
import { MemoryRouter } from 'react-router-dom';

import { renderWithProviders as render, testingLibrary } from '../../util/testHelpers';
import { fetchTaskLinkDraft } from '../../util/api';

import GuestListingWizard from './GuestListingWizard';

const { screen, fireEvent, waitFor, act } = testingLibrary;

// The voice assistant stand-in records what the wizard hands it and whether it
// was ever torn down: unmounting it hangs up the conversation.
const mockIntake = { props: null, mounts: 0, unmounts: 0 };

jest.mock('../../components/VoiceIntake/VoiceIntake', () => {
  const React = require('react');
  return {
    __esModule: true,
    default: props => {
      React.useEffect(() => {
        mockIntake.mounts += 1;
        return () => {
          mockIntake.unmounts += 1;
        };
      }, []);
      mockIntake.props = props;
      return null;
    },
  };
});

jest.mock('../../components/Page/Page', () => ({
  __esModule: true,
  default: ({ children }) => <div>{children}</div>,
}));

jest.mock('../../components/LayoutComposer', () => {
  const PassThrough = ({ children }) => <div>{children}</div>;
  return {
    __esModule: true,
    default: PassThrough,
    LayoutSingleColumn: PassThrough,
    LayoutSideNavigation: PassThrough,
  };
});

jest.mock('../../components/CategorySpecialistsCard/CategorySpecialistsCard', () => ({
  __esModule: true,
  default: () => null,
}));

jest.mock('../TopbarContainer/TopbarContainer', () => () => null);

jest.mock('../../components/LocationAutocompleteInput/LocationAutocompleteInputImpl', () => () =>
  null
);

// What the wizard finds saved in the browser from an earlier visit.
const mockStorage = { saved: null };

jest.mock('../../util/guestListingStorage', () => ({
  getGuestListingData: async () => mockStorage.saved,
  saveGuestListingData: async () => {},
  saveImagesToStorage: async () => [],
}));

jest.mock('../../util/api', () => ({
  ...jest.requireActual('../../util/api'),
  fetchTaskLinkDraft: jest.fn(),
}));

const mockConfig = {
  categoryConfiguration: {
    categories: [
      {
        id: 'repairs_main',
        name: 'Ремонт',
        subcategories: [{ id: 'electric_work', name: 'Электрика' }],
      },
      { id: 'cleaning', name: 'Уборка', subcategories: [] },
    ],
  },
};

jest.mock('../../context/configurationContext', () => ({
  ...jest.requireActual('../../context/configurationContext'),
  useConfiguration: () => mockConfig,
}));

const signedIn = { user: { currentUser: { id: { uuid: 'user-1' }, attributes: {} } } };

const titleStep = {
  title: 'Нужен электрик',
  description: 'Не работают розетки на кухне, приходить после 18:00.',
};

const marina = {
  search: 'Dubai Marina',
  predictions: [],
  selectedPlace: { address: 'Dubai Marina', origin: { lat: 25.08, lng: 55.14 }, bounds: null },
};

const stepHeading = key => screen.findByRole('heading', { name: `GuestListingWizard.${key}` });

const renderWizard = async () => {
  render(<GuestListingWizard />, { initialState: signedIn });
  await waitFor(() => expect(mockIntake.props).not.toBeNull());
};

const voiceFills = fields => {
  let shown;
  act(() => {
    shown = mockIntake.props.onFields(fields, { sessionId: 'sess_1' });
  });
  return shown;
};

describe('GuestListingWizard with the voice assistant', () => {
  beforeEach(() => {
    mockIntake.props = null;
    mockIntake.mounts = 0;
    mockIntake.unmounts = 0;
    mockStorage.saved = null;
  });

  // «Далее» used to end the conversation without a word: the assistant lived
  // inside the first step and went away with it.
  it('keeps the conversation going when the person presses «Далее»', async () => {
    await renderWizard();

    fireEvent.change(screen.getByPlaceholderText('GuestListingWizard.titlePlaceholder'), {
      target: { value: titleStep.title },
    });
    fireEvent.change(screen.getByPlaceholderText('GuestListingWizard.descriptionPlaceholder'), {
      target: { value: titleStep.description },
    });
    fireEvent.click(screen.getByRole('button', { name: 'GuestListingWizard.next' }));

    expect(await stepHeading('detailsStepTitle')).toBeInTheDocument();
    expect(mockIntake.mounts).toBe(1);
    expect(mockIntake.unmounts).toBe(0);
    expect(mockIntake.props.screen).toEqual({
      step: 'details',
      number: 2,
      total: 5,
      missing: ['category', 'deadline'],
    });
  });

  it('moves on as the assistant fills each step and stops on the photos', async () => {
    await renderWizard();
    expect(mockIntake.props.screen.step).toBe('title');

    expect(voiceFills(titleStep)).toEqual({
      step: 'details',
      number: 2,
      total: 5,
      missing: ['category', 'deadline'],
    });
    expect(await stepHeading('detailsStepTitle')).toBeInTheDocument();

    expect(voiceFills({ category: 'repairs_main', deadline: 'today' }).step).toBe('location');
    expect(voiceFills({ location: marina }).step).toBe('pricing');
    expect(voiceFills({ price: 400 })).toEqual({ step: 'photos', number: 5, total: 5, missing: [] });

    expect(await stepHeading('photosStepTitle')).toBeInTheDocument();
    expect(mockIntake.props.currentFields).toMatchObject({
      title: titleStep.title,
      category: 'repairs_main',
      address: 'Dubai Marina',
      price: 400,
    });
  });

  it('jumps straight to the photos when the whole task is told at once', async () => {
    await renderWizard();

    const shown = voiceFills({
      ...titleStep,
      category: 'repairs_main',
      deadline: 'week',
      location: marina,
      price: 300,
    });

    expect(shown.step).toBe('photos');
    expect(await stepHeading('photosStepTitle')).toBeInTheDocument();
  });

  it('stays on the open step when the assistant changes an earlier one', async () => {
    await renderWizard();
    voiceFills(titleStep);

    const shown = voiceFills({ title: 'Нужен электрик срочно' });

    expect(shown.step).toBe('details');
    expect(mockIntake.props.currentFields.title).toBe('Нужен электрик срочно');
  });

  it('keeps a subcategory only while the category stays the same', async () => {
    await renderWizard();
    voiceFills({ ...titleStep, category: 'repairs_main', subcategory: 'electric_work' });
    voiceFills({ deadline: 'today' });
    expect(mockIntake.props.currentFields.subcategory).toBe('electric_work');

    voiceFills({ category: 'repairs_main' });
    expect(mockIntake.props.currentFields.subcategory).toBe('electric_work');

    voiceFills({ category: 'cleaning' });
    expect(mockIntake.props.currentFields.subcategory).toBe('');
  });
});

describe('GuestListingWizard opened from a task prepared in ChatGPT', () => {
  const prepared = {
    title: 'Почистить кондиционер',
    description: 'Два сплит-системы в квартире, капает вода из внутреннего блока.',
    category: 'repairs_main',
    subcategory: 'electric_work',
    deadline: 'week',
    price: 350,
  };

  const renderFromLink = async () => {
    render(
      <MemoryRouter initialEntries={['/l/new?draft=tok_123456789012345']}>
        <GuestListingWizard />
      </MemoryRouter>,
      { initialState: signedIn }
    );
    await waitFor(() => expect(fetchTaskLinkDraft).toHaveBeenCalledWith('tok_123456789012345'));
    // Lets the saved form and the draft land before the test looks at the form.
    await act(async () => {});
  };

  beforeEach(() => {
    mockIntake.props = null;
    mockStorage.saved = null;
    fetchTaskLinkDraft.mockReset();
    fetchTaskLinkDraft.mockResolvedValue({ fields: prepared });
  });

  it('fills the form with the prepared task', async () => {
    await renderFromLink();

    expect(
      await screen.findByDisplayValue('Почистить кондиционер')
    ).toBeInTheDocument();
    expect(mockIntake.props.currentFields).toMatchObject({
      description: prepared.description,
      category: 'repairs_main',
      subcategory: 'electric_work',
      deadline: 'week',
      price: 350,
    });
  });

  // The prepared task is a new one; an unfinished task's address and photos
  // would end up on it otherwise.
  it('does not mix it with an unfinished task saved earlier', async () => {
    mockStorage.saved = {
      title: 'Старое задание про уборку',
      description: 'Генеральная уборка квартиры после ремонта.',
      category: 'cleaning',
      location: { selectedPlace: { address: 'Dubai Marina' } },
      images: ['photo-1'],
    };
    await renderFromLink();

    expect(await screen.findByDisplayValue('Почистить кондиционер')).toBeInTheDocument();
    expect(mockIntake.props.currentFields.address).toBeUndefined();
  });

  it('keeps the person’s edits when the same link is opened again', async () => {
    mockStorage.saved = { ...prepared, title: 'Почистить два кондиционера', linkDraftToken: 'tok_123456789012345' };
    await renderFromLink();

    expect(await screen.findByDisplayValue('Почистить два кондиционера')).toBeInTheDocument();
  });

  it('opens the empty form when the link has expired', async () => {
    fetchTaskLinkDraft.mockRejectedValue(new Error('Draft not found'));
    await renderFromLink();

    await waitFor(() => expect(mockIntake.props.currentFields.title).toBe(''));
  });
});

describe('GuestListingWizard opened from a service page', () => {
  const renderWithSearch = async search => {
    render(
      <MemoryRouter initialEntries={[`/l/new${search}`]}>
        <GuestListingWizard />
      </MemoryRouter>,
      { initialState: signedIn }
    );
    await waitFor(() => expect(mockIntake.props).not.toBeNull());
  };

  beforeEach(() => {
    mockIntake.props = null;
    mockStorage.saved = null;
  });

  it('starts with the service of the page chosen', async () => {
    await renderWithSearch('?category=repairs_main&subcategory=electric_work');

    await waitFor(() =>
      expect(mockIntake.props.currentFields).toMatchObject({
        category: 'repairs_main',
        subcategory: 'electric_work',
      })
    );
  });

  it('puts the service over the one of an unfinished task and keeps its text', async () => {
    mockStorage.saved = { title: 'Старое задание', category: 'cleaning', subcategory: '' };
    await renderWithSearch('?category=repairs_main&subcategory=electric_work');

    await waitFor(() =>
      expect(mockIntake.props.currentFields).toMatchObject({
        title: 'Старое задание',
        category: 'repairs_main',
        subcategory: 'electric_work',
      })
    );
  });

  it('ignores a service the marketplace does not have', async () => {
    mockStorage.saved = { title: 'Старое задание', category: 'cleaning', subcategory: '' };
    await renderWithSearch('?category=nope&subcategory=hvac');

    await waitFor(() =>
      expect(mockIntake.props.currentFields).toMatchObject({
        title: 'Старое задание',
        category: 'cleaning',
      })
    );
  });
});
