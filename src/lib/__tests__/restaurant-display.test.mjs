// Session 52, Mobile-1 (R01/R02/R20, Q184/Q112): restaurant data is displayed honestly.
// Missing fields (null, undefined, '', whitespace) must never be replaced by invented values.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const d = require('../../../.temp/test-dist/lib/restaurant/display.js');

const MISSING = [null, undefined, '', '   ', '\n\t'];

// Shape of the current backend DTO (mapRestaurantToDTO on BE main 9b494df), all fields present.
const CURRENT_RESPONSE = {
  _id: '6650a1b2c3d4e5f600000001',
  name: 'Quán Bún Bò Huế O Xuân',
  tenQuan: 'Quán Bún Bò Huế O Xuân',
  address: '12 Nguyễn Trãi, Quận 1, TP. Hồ Chí Minh',
  diaChi: '12 Nguyễn Trãi, Quận 1, TP. Hồ Chí Minh',
  coverImage: 'https://res.cloudinary.com/demo/image/upload/bun-bo.jpg',
  avatarUrl: 'https://res.cloudinary.com/demo/image/upload/bun-bo.jpg',
  rating: 4.3,
  diemTrungBinh: 4.3,
  ratingScale: '5_point',
  ratingSource: 'imported',
  priceRange: '35.000đ - 60.000đ',
  giaCa: '35.000đ - 60.000đ',
  openingHours: '06:00 - 21:00',
  gioMoCua: '06:00 - 21:00',
  phone: '028 3822 1234',
  contactPhone: '028 3822 1234',
  lat: 10.7731,
  lon: 106.7004,
  status: 'open',
};

// Shape after BE-1 (Q184): missing fields are null.
const NULL_RESPONSE = {
  _id: '6650a1b2c3d4e5f600000002',
  name: null,
  tenQuan: null,
  address: null,
  diaChi: null,
  coverImage: '',
  avatarUrl: '',
  rating: 3,
  diemTrungBinh: 3,
  ratingScale: 'default',
  ratingSource: 'none',
  priceRange: null,
  giaCa: null,
  openingHours: null,
  gioMoCua: null,
  openTime: null,
  phone: null,
  contactPhone: null,
  lat: null,
  lon: null,
  status: null,
};

describe('cleanText', () => {
  it('returns null for missing or blank values and non-strings', () => {
    for (const v of [...MISSING, 0, 12, true, {}, []]) assert.equal(d.cleanText(v), null);
  });
  it('trims real text', () => {
    assert.equal(d.cleanText('  Phở  '), 'Phở');
  });
});

describe('text fields (name, address, price, hours)', () => {
  it('return null for every missing variant instead of a default', () => {
    for (const v of MISSING) {
      const r = { name: v, tenQuan: v, address: v, diaChi: v, priceRange: v, giaCa: v, openingHours: v, gioMoCua: v, openTime: v };
      assert.equal(d.getRestaurantName(r), null);
      assert.equal(d.getRestaurantAddress(r), null);
      assert.equal(d.getRestaurantPriceRange(r), null);
      assert.equal(d.getRestaurantOpeningHours(r), null);
    }
  });
  it('return null for a null/undefined restaurant', () => {
    for (const r of [null, undefined]) {
      assert.equal(d.getRestaurantName(r), null);
      assert.equal(d.getRestaurantPhone(r), null);
      assert.equal(d.getRestaurantImageUrl(r), null);
      assert.equal(d.getRestaurantRating(r), null);
      assert.equal(d.buildDirectionsUrl(r), null);
      assert.equal(d.getRestaurantOperatingStatus(r), 'unknown');
    }
  });
  it('fall back between English and Vietnamese keys of real data', () => {
    const r = { name: null, tenQuan: 'Cơm Tấm', address: '', diaChi: '5 Lê Lợi', priceRange: undefined, giaCa: '40.000đ', openingHours: null, gioMoCua: '07:00 - 20:00' };
    assert.equal(d.getRestaurantName(r), 'Cơm Tấm');
    assert.equal(d.getRestaurantAddress(r), '5 Lê Lợi');
    assert.equal(d.getRestaurantPriceRange(r), '40.000đ');
    assert.equal(d.getRestaurantOpeningHours(r), '07:00 - 20:00');
  });
  it('keep the current backend response values unchanged (compatibility)', () => {
    assert.equal(d.getRestaurantName(CURRENT_RESPONSE), 'Quán Bún Bò Huế O Xuân');
    assert.equal(d.getRestaurantAddress(CURRENT_RESPONSE), CURRENT_RESPONSE.address);
    assert.equal(d.getRestaurantPriceRange(CURRENT_RESPONSE), '35.000đ - 60.000đ');
    assert.equal(d.getRestaurantOpeningHours(CURRENT_RESPONSE), '06:00 - 21:00');
  });
  it('handle the null contract of BE-1 without inventing data', () => {
    assert.equal(d.getRestaurantName(NULL_RESPONSE), null);
    assert.equal(d.getRestaurantAddress(NULL_RESPONSE), null);
    assert.equal(d.getRestaurantPriceRange(NULL_RESPONSE), null);
    assert.equal(d.getRestaurantOpeningHours(NULL_RESPONSE), null);
    assert.equal(d.getRestaurantPhone(NULL_RESPONSE), null);
    assert.equal(d.getRestaurantImageUrl(NULL_RESPONSE), null);
    assert.equal(d.getRestaurantRating(NULL_RESPONSE), null);
    assert.equal(d.buildDirectionsUrl(NULL_RESPONSE), null);
    assert.equal(d.getRestaurantOperatingStatus(NULL_RESPONSE), 'unknown');
  });
});

describe('phone and tel: URL', () => {
  it('never builds tel: from missing data', () => {
    for (const v of MISSING) {
      assert.equal(d.buildTelUrl(v), null);
      assert.equal(d.getRestaurantPhone({ phone: v, contactPhone: v, soDienThoai: v }), null);
    }
  });
  it('rejects malformed numbers', () => {
    for (const v of ['abc', '12345', '0901-abc-567', 'tel:0901234567', '+84 1234567890123456', '0901234567; rm', '++84901234567']) {
      assert.equal(d.normalizePhoneForDial(v), null, v);
      assert.equal(d.buildTelUrl(v), null, v);
    }
  });
  it('normalises valid Vietnamese and international numbers', () => {
    assert.equal(d.buildTelUrl('028 3822 1234'), 'tel:02838221234');
    assert.equal(d.buildTelUrl('0901.234.567'), 'tel:0901234567');
    assert.equal(d.buildTelUrl('(028) 3822-1234'), 'tel:02838221234');
    assert.equal(d.buildTelUrl(' +84 901 234 567 '), 'tel:+84901234567');
  });
  it('returns display text and dial digits from the first valid key', () => {
    assert.deepEqual(d.getRestaurantPhone({ phone: '', contactPhone: '0283 822 1234' }), { display: '0283 822 1234', dial: '02838221234' });
    assert.deepEqual(d.getRestaurantPhone({ phone: 'n/a', soDienThoai: '0901234567' }), { display: '0901234567', dial: '0901234567' });
  });
});

describe('image', () => {
  it('returns null for missing or non-http values (no stock photo)', () => {
    for (const v of [...MISSING, 'null', '/uploads/a.jpg', 'javascript:alert(1)', 'data:image/png;base64,AAAA', 'ftp://x/y.jpg']) {
      assert.equal(d.getRestaurantImageUrl({ coverImage: v, image: v, hinhAnh: v, avatarUrl: v }), null, String(v));
    }
  });
  it('returns the first real http(s) URL', () => {
    assert.equal(d.getRestaurantImageUrl({ coverImage: '', image: null, avatarUrl: 'https://cdn.example.vn/a.jpg' }), 'https://cdn.example.vn/a.jpg');
    assert.equal(d.getRestaurantImageUrl(CURRENT_RESPONSE), CURRENT_RESPONSE.coverImage);
  });
});

describe('coordinates and directions', () => {
  it('rejects missing, [0,0] and out-of-range coordinates', () => {
    for (const r of [{ lat: null, lon: null }, { lat: 0, lon: 0 }, { lat: 91, lon: 106 }, { lat: 10, lon: 181 }, { lat: 'x', lon: 106 }, { lat: '', lon: '' }]) {
      assert.equal(d.getRestaurantCoordinates(r), null, JSON.stringify(r));
    }
  });
  it('accepts numeric strings, lng alias and GeoJSON location', () => {
    assert.deepEqual(d.getRestaurantCoordinates({ lat: '10.77', lng: '106.70' }), { lat: 10.77, lon: 106.7 });
    assert.deepEqual(d.getRestaurantCoordinates({ location: { type: 'Point', coordinates: [106.7, 10.77] } }), { lat: 10.77, lon: 106.7 });
  });
  it('prefers coordinates, then the real address, else null (no default district)', () => {
    assert.equal(d.buildDirectionsUrl(CURRENT_RESPONSE), 'https://www.google.com/maps/search/?api=1&query=10.7731,106.7004');
    assert.equal(
      d.buildDirectionsUrl({ lat: null, lon: null, address: '5 Lê Lợi, Quận 1' }),
      'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent('5 Lê Lợi, Quận 1'),
    );
    for (const v of MISSING) assert.equal(d.buildDirectionsUrl({ lat: v, lon: v, address: v, diaChi: v }), null);
  });
});

describe('rating', () => {
  it('hides the backend neutral default and missing ratings', () => {
    assert.equal(d.getRestaurantRating({ rating: 3, ratingScale: 'default' }), null);
    assert.equal(d.getRestaurantRating({ rating: 3, ratingSource: 'none' }), null);
    for (const v of [...MISSING, 0, -1, 'abc', Number.NaN]) assert.equal(d.getRestaurantRating({ rating: v, diemTrungBinh: v }), null);
    assert.equal(d.formatRating(null), null);
  });
  it('shows real ratings, converting a 10-point value', () => {
    assert.equal(d.formatRating(d.getRestaurantRating(CURRENT_RESPONSE)), '4.3');
    assert.equal(d.getRestaurantRating({ diemTrungBinh: 8.6 }), 4.3);
    assert.equal(d.getRestaurantRating({ rating: '4.5' }), 4.5);
    assert.equal(d.getRestaurantRating({ rating: 11 }), null);
  });
});

describe('operating status (R20)', () => {
  it('maps backend status without assuming open', () => {
    assert.equal(d.getRestaurantOperatingStatus({ status: 'closed' }), 'closed');
    assert.equal(d.getRestaurantOperatingStatus({ status: ' CLOSED ' }), 'closed');
    assert.equal(d.getRestaurantOperatingStatus({ status: 'open' }), 'open');
    for (const v of [...MISSING, 'pending', 42]) assert.equal(d.getRestaurantOperatingStatus({ status: v }), 'unknown');
    assert.equal(d.RESTAURANT_CLOSED_LABEL, 'Đang tạm đóng cửa');
  });
});

describe('cuisine and distance', () => {
  it('returns real values or null', () => {
    assert.equal(d.getRestaurantCuisineLabel({ tags: ' Bún, Món Huế' }), 'Bún');
    assert.equal(d.getRestaurantCuisineLabel({ tags: '', cuisineTypes: ['', 'Phở'] }), 'Phở');
    assert.equal(d.getRestaurantCuisineLabel({ tags: null, cuisineTypes: [] }), null);
    assert.equal(d.formatDistanceKm(1.2), '1.2km');
    assert.equal(d.formatDistanceKm(0), '0km');
    for (const v of [...MISSING, -1, 'abc']) assert.equal(d.formatDistanceKm(v), null);
  });
});

describe('missing labels (Q112)', () => {
  it('uses neutral Vietnamese labels', () => {
    assert.equal(d.RESTAURANT_MISSING_LABELS.price, 'Chưa có thông tin giá');
    assert.equal(d.RESTAURANT_MISSING_LABELS.image, 'Chưa có hình ảnh');
    assert.equal(d.RESTAURANT_MISSING_LABELS.hours, 'Chưa có giờ hoạt động');
    assert.equal(d.RESTAURANT_MISSING_LABELS.phone, 'Chưa có số điện thoại');
  });
});

// Regression guard: restaurant screens must not re-introduce invented fallbacks.
describe('restaurant screens contain no invented fallbacks (source scan)', () => {
  const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
  const SCREENS = [
    'app/restaurant/[id].tsx',
    'app/(tabs)/index.tsx',
    'app/(tabs)/explore.tsx',
    'app/favorites.tsx',
    'app/ai-assistant.tsx',
    'app/itinerary/[id].tsx',
    'app/profile/edit.tsx',
    'components/RestaurantImage.tsx',
    'components/RestaurantMeta.tsx',
  ];
  const FORBIDDEN = [
    /images\.unsplash\.com/,
    /picsum\.photos/,
    /0912345678/,
    /0901 234 567/,
    /Gò Vấp, TP\. Hồ Chí Minh/,
    /'TP\. Hồ Chí Minh'/,
    /Nhà [Hh]àng GastroWise/,
    /\|\| ?'?4\.8'?/,
    /'30\.000đ/,
    /'150\.000đ - 300\.000đ'/,
    /'199\.000đ - 399\.000đ'/,
    /'08:00 - 22:00'/,
    /'Thực đơn phong phú'/,
  ];
  for (const rel of SCREENS) {
    it(rel, () => {
      const source = readFileSync(join(root, rel), 'utf8');
      for (const pattern of FORBIDDEN) assert.doesNotMatch(source, pattern, `${rel} matches ${pattern}`);
    });
  }
});
