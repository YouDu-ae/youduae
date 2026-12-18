jest.mock('../api-util/sdk', () => ({
  getSdk: jest.fn(),
  handleError: jest.fn((res, e) => res.status(e.status || 500).json({ error: 'sdk' })),
}));
jest.mock('../api-util/mobileSdk', () => ({
  hasBearerToken: jest.fn(),
  userSdkFromBearer: jest.fn(),
}));
jest.mock('../api-util/notifyListingPublished', () => ({
  CATEGORY_LABELS: { repairs_main: 'Ремонт', Delivery: 'Курьеры', Photo: 'Фото' },
}));

const { getSdk } = require('../api-util/sdk');
const { hasBearerToken, userSdkFromBearer } = require('../api-util/mobileSdk');
const performerProfile = require('./performer-profile');

const IMAGE = 'https://sharetribe.imgix.net/abc/photo.jpg';

const response = () => {
  const res = {};
  res.status = jest.fn(() => res);
  res.json = jest.fn(() => res);
  return res;
};

const userSdk = userType => ({
  currentUser: {
    show: jest.fn().mockResolvedValue({
      data: { data: { attributes: { profile: { publicData: { userType } } } } },
    }),
    updateProfile: jest.fn().mockResolvedValue({}),
  },
});

beforeEach(() => {
  jest.clearAllMocks();
  hasBearerToken.mockReturnValue(true);
});

describe('POST /api/performer-profile', () => {
  it('saves the categories, «О себе» and portfolio of the app’s specialist', async () => {
    const sdk = userSdk('customer');
    userSdkFromBearer.mockReturnValue(sdk);
    const res = response();

    await performerProfile(
      {
        headers: { authorization: 'Bearer token' },
        body: {
          serviceCategories: ['Delivery', 'unknown', 'Delivery', 'Photo'],
          bio: 'Перевожу мебель',
          portfolio: [{ imageId: 'img-1', imageUrl: IMAGE, status: 'pending', extra: 1 }],
        },
      },
      res
    );

    expect(sdk.currentUser.updateProfile).toHaveBeenCalledWith({
      bio: 'Перевожу мебель',
      publicData: {
        serviceCategories: ['Delivery', 'Photo'],
        portfolio: [{ imageId: 'img-1', imageUrl: IMAGE, status: 'pending' }],
      },
    });
    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.json).toHaveBeenCalledWith({ serviceCategories: ['Delivery', 'Photo'] });
  });

  it('uses the site session when there is no Bearer token and leaves out fields not sent', async () => {
    hasBearerToken.mockReturnValue(false);
    const sdk = userSdk('customer');
    getSdk.mockReturnValue(sdk);

    await performerProfile(
      { headers: {}, body: { serviceCategories: ['repairs_main'] } },
      response()
    );

    expect(sdk.currentUser.updateProfile).toHaveBeenCalledWith({
      publicData: { serviceCategories: ['repairs_main'] },
    });
  });

  it('refuses a profile without one valid category', async () => {
    const sdk = userSdk('customer');
    userSdkFromBearer.mockReturnValue(sdk);

    for (const serviceCategories of [[], ['unknown'], 'Delivery', undefined]) {
      const res = response();
      await performerProfile({ headers: {}, body: { serviceCategories } }, res);
      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.json).toHaveBeenCalledWith({
        error: 'category_required',
        message: 'Выберите хотя бы одну категорию',
      });
    }
    expect(sdk.currentUser.updateProfile).not.toHaveBeenCalled();
  });

  it('refuses a long «О себе» and photos that are not Sharetribe images or too many', async () => {
    userSdkFromBearer.mockReturnValue(userSdk('customer'));
    const cases = [
      [{ bio: 'x'.repeat(5001) }, 'invalid_bio'],
      [{ bio: 42 }, 'invalid_bio'],
      [{ portfolio: [{ imageUrl: 'https://example.com/a.jpg' }] }, 'invalid_portfolio'],
      [{ portfolio: Array.from({ length: 6 }, () => ({ imageUrl: IMAGE })) }, 'invalid_portfolio'],
      [{ portfolio: 'none' }, 'invalid_portfolio'],
    ];
    for (const [fields, error] of cases) {
      const res = response();
      await performerProfile(
        { headers: {}, body: { serviceCategories: ['Photo'], ...fields } },
        res
      );
      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.json.mock.calls[0][0].error).toBe(error);
    }
  });

  it('answers 401 without a session and 403 for a task author', async () => {
    userSdkFromBearer.mockReturnValue({
      currentUser: { show: jest.fn().mockRejectedValue(new Error('401')) },
    });
    const anonymous = response();
    await performerProfile({ headers: {}, body: { serviceCategories: ['Photo'] } }, anonymous);
    expect(anonymous.status).toHaveBeenCalledWith(401);

    const author = userSdk('provider');
    userSdkFromBearer.mockReturnValue(author);
    const res = response();
    await performerProfile({ headers: {}, body: { serviceCategories: ['Photo'] } }, res);
    expect(res.status).toHaveBeenCalledWith(403);
    expect(author.currentUser.updateProfile).not.toHaveBeenCalled();
  });
});
