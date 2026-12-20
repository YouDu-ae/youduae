const mockSend = jest.fn();

jest.mock('../db', () => ({
  getUserIdsWithApp: jest.fn(),
}));
jest.mock('../api/send-notification', () => ({
  sendNewTaskNotification: (...args) => mockSend(...args),
}));

const db = require('../db');
const { buildAlert, matchTask, notifyProSpecialists, taskFromListing } = require('./taskAlerts');

const MARINA = { lat: 25.0805, lng: 55.1403 };
const JLT = { lat: 25.0693, lng: 55.1414 };
const DOWNTOWN = { lat: 25.1972, lng: 55.2744 };
// 10:00 in Dubai.
const DAYTIME = new Date('2026-12-20T06:00:00Z');

const task = (extra = {}) => ({
  listingId: 'task-1',
  title: 'Сломался душ',
  price: '300 AED',
  categoryId: 'repairs_main',
  subcategoryId: null,
  point: MARINA,
  authorId: 'author-1',
  ...extra,
});

const specialist = ({ publicData = {}, taskAlerts, ...attributes } = {}) => ({
  attributes: {
    banned: false,
    deleted: false,
    ...attributes,
    profile: {
      publicData: { userType: 'customer', serviceCategories: ['repairs_main'], ...publicData },
      privateData: taskAlerts === undefined ? {} : { taskAlerts },
    },
  },
});

const match = (user, taskExtra, now = DAYTIME) => matchTask({ task: task(taskExtra), user, now });

describe('matchTask', () => {
  it('tells a specialist about any task in their categories when nothing is set up', () => {
    expect(match(specialist())).toEqual({ distanceKm: null, nearby: false, quiet: false });
  });

  it('leaves out tasks in other categories, task authors and switched-off alerts', () => {
    expect(match(specialist(), { categoryId: 'Delivery' })).toBeNull();
    expect(match(specialist({ publicData: { userType: 'provider' } }))).toBeNull();
    expect(match(specialist({ taskAlerts: { enabled: false } }))).toBeNull();
  });

  it('leaves out banned and deleted accounts', () => {
    expect(match(specialist({ banned: true }))).toBeNull();
    expect(match(specialist({ deleted: true }))).toBeNull();
  });

  it('narrows a category to the chosen subcategories when the task names one', () => {
    const plumber = specialist({ publicData: { subcategories: '{"repairs_main":["plumbing"]}' } });

    expect(match(plumber, { subcategoryId: 'plumbing' })).not.toBeNull();
    expect(match(plumber, { subcategoryId: 'electric_work' })).toBeNull();
    expect(match(plumber, { subcategoryId: null })).not.toBeNull();
  });

  it('reads subcategories kept as an object, and ignores a broken value', () => {
    const asObject = specialist({ publicData: { subcategories: { repairs_main: ['hvac'] } } });
    const broken = specialist({ publicData: { subcategories: '{not json' } });

    expect(match(asObject, { subcategoryId: 'plumbing' })).toBeNull();
    expect(match(broken, { subcategoryId: 'plumbing' })).not.toBeNull();
  });

  it('keeps to the radius around the saved point', () => {
    const nearJlt = specialist({ taskAlerts: { center: JLT, radiusKm: 5 } });

    const nearby = match(nearJlt);
    expect(nearby.nearby).toBe(true);
    expect(nearby.distanceKm).toBeCloseTo(1.25, 1);
    expect(match(nearJlt, { point: DOWNTOWN })).toBeNull();
  });

  it('does not rule out a task without a point, such as online work', () => {
    const nearJlt = specialist({ taskAlerts: { center: JLT, radiusKm: 5 } });

    expect(match(nearJlt, { point: null })).toEqual({
      distanceKm: null,
      nearby: false,
      quiet: false,
    });
  });

  it('gives the distance across the UAE, and ignores a radius it does not offer or without a point', () => {
    const anywhere = specialist({ taskAlerts: { center: JLT, radiusKm: null } });
    const oddRadius = specialist({ taskAlerts: { center: JLT, radiusKm: 7 } });
    const noCenter = specialist({ taskAlerts: { radiusKm: 5 } });

    expect(match(anywhere, { point: DOWNTOWN })).toEqual(
      expect.objectContaining({ nearby: false, distanceKm: expect.any(Number) })
    );
    expect(match(oddRadius, { point: DOWNTOWN })).not.toBeNull();
    expect(match(noCenter, { point: DOWNTOWN })).toEqual(
      expect.objectContaining({ distanceKm: null })
    );
  });

  it('marks pushes inside quiet hours, across midnight and within a day', () => {
    const night = specialist({ taskAlerts: { quietHours: { from: '22:00', to: '08:00' } } });
    const lunch = specialist({ taskAlerts: { quietHours: { from: '13:00', to: '15:00' } } });

    expect(match(night, {}, new Date('2026-12-20T20:30:00Z')).quiet).toBe(true);
    expect(match(night, {}, new Date('2026-12-20T03:59:00Z')).quiet).toBe(true);
    expect(match(night, {}, new Date('2026-12-20T04:00:00Z')).quiet).toBe(false);
    expect(match(night, {}, DAYTIME).quiet).toBe(false);
    expect(match(lunch, {}, new Date('2026-12-20T10:00:00Z')).quiet).toBe(true);
    expect(match(lunch, {}, DAYTIME).quiet).toBe(false);
  });

  it('ignores quiet hours it cannot read', () => {
    const broken = specialist({ taskAlerts: { quietHours: { from: '25:00', to: '08:00' } } });

    expect(match(broken, {}, new Date('2026-12-20T20:30:00Z')).quiet).toBe(false);
  });
});

describe('buildAlert', () => {
  it('says how close the task is when the specialist set a radius', () => {
    expect(buildAlert({ task: task(), match: { distanceKm: 3.24, nearby: true } })).toEqual({
      title: 'Новое задание рядом с вами',
      body: 'Сломался душ · 300 AED\nDubai Marina · 3,2 км от вас',
    });
  });

  it('rounds longer distances to whole kilometres', () => {
    const { body } = buildAlert({ task: task(), match: { distanceKm: 14.6, nearby: false } });

    expect(body).toBe('Сломался душ · 300 AED\nDubai Marina · 15 км от вас');
  });

  it('names the category alert, the reopening and a task without a price', () => {
    const noDistance = { distanceKm: null, nearby: false };

    expect(buildAlert({ task: task(), match: noDistance }).title).toBe(
      'Новое задание в вашей категории'
    );
    expect(buildAlert({ task: task(), match: noDistance, reopened: true }).title).toBe(
      'Задание снова ищет исполнителя'
    );
    expect(buildAlert({ task: task({ price: null, point: null }), match: noDistance }).body).toBe(
      'Сломался душ · Цена договорная'
    );
  });

  it('names no place outside the known communities', () => {
    const sharjah = task({ point: { lat: 25.3463, lng: 55.4209 } });

    expect(buildAlert({ task: sharjah, match: { distanceKm: null, nearby: false } }).body).toBe(
      'Сломался душ · 300 AED'
    );
  });
});

describe('taskFromListing', () => {
  it('takes the category, subcategory, point and author off the listing', () => {
    const listing = {
      attributes: {
        title: 'Сломался душ',
        geolocation: { lat: 25.08, lng: 55.14 },
        publicData: { categoryLevel1: 'repairs_main', categoryLevel2: 'plumbing' },
      },
      relationships: { author: { data: { id: { uuid: 'author-1' } } } },
    };

    expect(taskFromListing({ listingId: 'task-1', listing, price: '300 AED' })).toEqual({
      listingId: 'task-1',
      title: 'Сломался душ',
      price: '300 AED',
      categoryId: 'repairs_main',
      subcategoryId: 'plumbing',
      point: { lat: 25.08, lng: 55.14 },
      authorId: 'author-1',
    });
  });
});

describe('notifyProSpecialists', () => {
  const users = {
    'pro-near': specialist({ taskAlerts: { center: JLT, radiusKm: 5 } }),
    'pro-far': specialist({ taskAlerts: { center: DOWNTOWN, radiusKm: 5 } }),
    'pro-quiet': specialist({ taskAlerts: { quietHours: { from: '00:00', to: '23:59' } } }),
    'pro-removed': specialist(),
  };
  const integrationSdk = {
    users: {
      show: jest.fn(async ({ id }) => {
        if (!users[id]) {
          const error = new Error('Not found');
          error.status = 404;
          throw error;
        }
        return { data: { data: users[id] } };
      }),
    },
  };

  beforeEach(() => {
    mockSend.mockReset().mockResolvedValue({ success: true, sent: 1 });
    integrationSdk.users.show.mockClear();
    db.getUserIdsWithApp.mockReset().mockResolvedValue([
      'pro-near',
      'pro-far',
      'pro-quiet',
      'pro-removed',
      'author-1',
      'pro-gone',
    ]);
  });

  it('pushes to the YouDu Pro specialists the task suits, and to nobody else', async () => {
    const result = await notifyProSpecialists({
      integrationSdk,
      task: task(),
      excludeUserIds: ['pro-removed'],
      now: DAYTIME,
    });

    expect(db.getUserIdsWithApp).toHaveBeenCalledWith('pro');
    const shown = integrationSdk.users.show.mock.calls.map(([params]) => params.id).sort();
    expect(shown).toEqual(['pro-far', 'pro-gone', 'pro-near', 'pro-quiet']);
    const recipients = mockSend.mock.calls.map(([push]) => push.recipientId).sort();
    expect(recipients).toEqual(['pro-near', 'pro-quiet']);
    expect(mockSend).toHaveBeenCalledWith(
      expect.objectContaining({
        recipientId: 'pro-near',
        listingId: 'task-1',
        title: 'Новое задание рядом с вами',
        reopened: false,
        quiet: false,
      })
    );
    expect(mockSend).toHaveBeenCalledWith(
      expect.objectContaining({ recipientId: 'pro-quiet', quiet: true })
    );
    expect(result).toEqual({ candidates: 4, matched: 2, sent: 2, failed: 0 });
  });

  it('keeps going past a specialist whose profile cannot be read', async () => {
    const error = jest.spyOn(console, 'error').mockImplementation(() => {});
    integrationSdk.users.show.mockImplementationOnce(async () => {
      throw new Error('socket hang up');
    });

    const result = await notifyProSpecialists({ integrationSdk, task: task(), now: DAYTIME });

    expect(result.failed).toBe(1);
    expect(result.sent).toBeGreaterThan(0);
    error.mockRestore();
  });

  it('marks a reopened task', async () => {
    await notifyProSpecialists({ integrationSdk, task: task(), reopened: true, now: DAYTIME });

    expect(mockSend).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'Задание снова ищет исполнителя', reopened: true })
    );
  });

  it('sends nothing for a task without a category', async () => {
    const result = await notifyProSpecialists({ integrationSdk, task: task({ categoryId: null }) });

    expect(result).toEqual({ skipped: 'no-category' });
    expect(db.getUserIdsWithApp).not.toHaveBeenCalled();
  });
});
