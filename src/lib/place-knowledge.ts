import { logNonFatalError } from './errors';

export interface PlaceSuggestion {
  canonicalName: string;
  lat: number;
  lng: number;
  tagline: string;
  placesToVisit: string[];
  localFood: string[];
  recommendedStayHours: number;
}

const KNOWN_PLACES: Record<string, PlaceSuggestion> = {
  delhi: {
    canonicalName: 'New Delhi',
    lat: 28.6139,
    lng: 77.209,
    tagline: 'Historic capital blending Mughal monuments & bustling bazaars',
    placesToVisit: ['Red Fort', 'Humayun’s Tomb', 'India Gate', 'Qutub Minar'],
    localFood: [
      'Chole Bhature',
      'Paranthe Wali Gali',
      'Butter Chicken',
      'Daulat Ki Chaat',
    ],
    recommendedStayHours: 24,
  },
  jaipur: {
    canonicalName: 'Jaipur',
    lat: 26.9124,
    lng: 75.7873,
    tagline: 'The Pink City of royal forts, palaces & vibrant markets',
    placesToVisit: ['Amber Fort', 'Hawa Mahal', 'City Palace', 'Nahargarh Sunset Point'],
    localFood: ['Dal Baati Churma', 'Pyaz Kachori', 'Lassi at Lassiwala', 'Ghevar'],
    recommendedStayHours: 36,
  },
  ajmer: {
    canonicalName: 'Ajmer',
    lat: 26.4499,
    lng: 74.6399,
    tagline: 'Pilgrimage & lakeside heritage gateway in the Aravallis',
    placesToVisit: ['Ajmer Sharif Dargah', 'Ana Sagar Lake', 'Adhai Din Ka Jhonpra'],
    localFood: ['Kadhi Kachori', 'Sohan Halwa', 'Malpua'],
    recommendedStayHours: 6,
  },
  pushkar: {
    canonicalName: 'Pushkar',
    lat: 26.4897,
    lng: 74.5511,
    tagline: 'Sacred desert town with serene ghats & rooftop cafes',
    placesToVisit: ['Pushkar Lake & Ghats', 'Brahma Temple', 'Savitri Mata Ropeway'],
    localFood: ['Malpua', 'Falafel Wraps', 'Rose Lassi', 'Kachori'],
    recommendedStayHours: 18,
  },
  udaipur: {
    canonicalName: 'Udaipur',
    lat: 24.5854,
    lng: 73.7125,
    tagline: 'City of Lakes with marble palaces and sunset boat rides',
    placesToVisit: [
      'City Palace',
      'Lake Pichola Boat Ride',
      'Saheliyon-ki-Bari',
      'Monsoon Palace',
    ],
    localFood: ['Gatte ki Sabzi', 'Mirchi Bada', 'Laal Maas', 'Mawa Kachori'],
    recommendedStayHours: 36,
  },
  jodhpur: {
    canonicalName: 'Jodhpur',
    lat: 26.2389,
    lng: 73.0243,
    tagline: 'The Blue City crowned by towering Mehrangarh Fort',
    placesToVisit: [
      'Mehrangarh Fort',
      'Jaswant Thada',
      'Clock Tower Market',
      'Toorji Ka Jhalra',
    ],
    localFood: ['Mirchi Vada', 'Makhaniya Lassi', 'Mawa Kachori'],
    recommendedStayHours: 24,
  },
  jaisalmer: {
    canonicalName: 'Jaisalmer',
    lat: 26.9157,
    lng: 70.9083,
    tagline: 'Golden Fortress rising from the Thar Desert dunes',
    placesToVisit: [
      'Jaisalmer Fort',
      'Sam Sand Dunes',
      'Patwon Ki Haveli',
      'Gadisar Lake',
    ],
    localFood: ['Ker Sangri', 'Ghotua Ladoo', 'Bhang Lassi'],
    recommendedStayHours: 36,
  },
  agra: {
    canonicalName: 'Agra',
    lat: 27.1767,
    lng: 78.0081,
    tagline: 'Home to the Taj Mahal and Mughal architectural wonders',
    placesToVisit: ['Taj Mahal', 'Agra Fort', 'Mehtab Bagh', 'Fatehpur Sikri'],
    localFood: ['Agra Petha', 'Bedai & Jalebi', 'Mughlai Kebabs'],
    recommendedStayHours: 16,
  },
  goa: {
    canonicalName: 'Goa',
    lat: 15.2993,
    lng: 74.124,
    tagline: 'Sun-drenched beaches, Portuguese heritage & coastal shacks',
    placesToVisit: [
      'Baga & Anjuna Beaches',
      'Fort Aguada',
      'Fontainhas Latin Quarter',
      'Dudhsagar Falls',
    ],
    localFood: ['Goan Fish Curry', 'Pork Vindaloo', 'Bebinca', 'Prawn Balchao'],
    recommendedStayHours: 72,
  },
  manali: {
    canonicalName: 'Manali',
    lat: 32.2432,
    lng: 77.1892,
    tagline: 'Himalayan valley hub for snow passes, pine trails & cafes',
    placesToVisit: ['Solang Valley', 'Hadimba Devi Temple', 'Old Manali', 'Atal Tunnel'],
    localFood: ['Siddu', 'River Trout', 'Tibetan Thukpa', 'Momos'],
    recommendedStayHours: 48,
  },
  shimla: {
    canonicalName: 'Shimla',
    lat: 31.1048,
    lng: 77.1734,
    tagline: 'Colonial hill station ridge with cedar forests & toy train',
    placesToVisit: ['The Ridge & Mall Road', 'Jakhoo Temple', 'Kufri', 'Christ Church'],
    localFood: ['Chana Madra', 'Sidu', 'Babru', 'Hot Gulab Jamun'],
    recommendedStayHours: 24,
  },
  rishikesh: {
    canonicalName: 'Rishikesh',
    lat: 30.0869,
    lng: 78.2676,
    tagline: 'Adventure & yoga capital along the emerald Ganga',
    placesToVisit: [
      'Laxman Jhula',
      'Triveni Ghat Aarti',
      'White-water Rafting',
      'Beatles Ashram',
    ],
    localFood: ['Aloo Puri', 'Ayurvedic Thali', 'Cafe Bowls & Chai'],
    recommendedStayHours: 24,
  },
  varanasi: {
    canonicalName: 'Varanasi',
    lat: 25.3176,
    lng: 82.9739,
    tagline: 'Timeless riverfront city of ghats, silk & evening aarti',
    placesToVisit: [
      'Dashashwamedh Ghat',
      'Kashi Vishwanath',
      'Sarnath',
      'Sunrise Boat Ride',
    ],
    localFood: ['Banarasi Paan', 'Kachori Sabzi', 'Malaiyyo', 'Blue Lassi'],
    recommendedStayHours: 36,
  },
  mumbai: {
    canonicalName: 'Mumbai',
    lat: 19.076,
    lng: 72.8777,
    tagline: 'Vibrant coastal metropolis of Art Deco, sea links & street food',
    placesToVisit: ['Gateway of India', 'Marine Drive', 'Elephanta Caves', 'Bandra Fort'],
    localFood: ['Vada Pav', 'Pav Bhaji', 'Bombay Sandwich', 'Keema Pav'],
    recommendedStayHours: 36,
  },
  bengaluru: {
    canonicalName: 'Bengaluru',
    lat: 12.9716,
    lng: 77.5946,
    tagline: 'Garden City of craft breweries, parks & tech energy',
    placesToVisit: [
      'Cubbon Park',
      'Lalbagh Botanical Garden',
      'Bangalore Palace',
      'Church Street',
    ],
    localFood: ['Masala Dosa at CTR/Vidyarthi Bhavan', 'Filter Coffee', 'Bisi Bele Bath'],
    recommendedStayHours: 24,
  },
  patna: {
    canonicalName: 'Patna',
    lat: 25.5941,
    lng: 85.1376,
    tagline: 'Ancient Pataliputra heritage along the Ganges',
    placesToVisit: [
      'Golghar',
      'Bihar Museum',
      'Takht Sri Patna Sahib',
      'Buddha Smriti Park',
    ],
    localFood: ['Litti Chokha', 'Khaja', 'Tilkut', 'Dal Pitha'],
    recommendedStayHours: 18,
  },
  kolkata: {
    canonicalName: 'Kolkata',
    lat: 22.5726,
    lng: 88.3639,
    tagline: 'City of Joy celebrated for heritage, tramways & sweets',
    placesToVisit: ['Victoria Memorial', 'Howrah Bridge', 'Park Street', 'Prinsep Ghat'],
    localFood: ['Kathi Roll', 'Phuchka', 'Kosha Mangsho', 'Mishti Doi & Rosogolla'],
    recommendedStayHours: 36,
  },
  darjeeling: {
    canonicalName: 'Darjeeling',
    lat: 27.041,
    lng: 88.2663,
    tagline: 'Misty tea-garden slopes facing Kanchenjunga peaks',
    placesToVisit: [
      'Tiger Hill Sunrise',
      'Batasia Loop',
      'Happy Valley Tea Estate',
      'Mall Road',
    ],
    localFood: ['Darjeeling First Flush Tea', 'Steamed Momos', 'Thukpa', 'Churpee'],
    recommendedStayHours: 36,
  },
  kochi: {
    canonicalName: 'Kochi',
    lat: 9.9312,
    lng: 76.2673,
    tagline: 'Spice-route port of Chinese fishing nets & Fort Kochi',
    placesToVisit: [
      'Fort Kochi',
      'Chinese Fishing Nets',
      'Mattancherry Palace',
      'Jew Town',
    ],
    localFood: ['Appam & Stew', 'Karimeen Pollichathu', 'Malabar Parotta'],
    recommendedStayHours: 24,
  },
  munnar: {
    canonicalName: 'Munnar',
    lat: 10.0889,
    lng: 77.0595,
    tagline: 'Rolling emerald tea plantations in the Western Ghats',
    placesToVisit: [
      'Eravikulam National Park',
      'Tea Museum',
      'Top Station',
      'Mattupetty Dam',
    ],
    localFood: ['Puttu & Kadala Curry', 'Cardamom Chai', 'Kerala Sadya'],
    recommendedStayHours: 24,
  },
  hyderabad: {
    canonicalName: 'Hyderabad',
    lat: 17.385,
    lng: 78.4867,
    tagline: 'City of Pearls, Golconda heritage & royal biryani',
    placesToVisit: ['Charminar', 'Golconda Fort', 'Hussain Sagar', 'Chowmahalla Palace'],
    localFood: ['Hyderabadi Dum Biryani', 'Irani Chai & Osmania Biscuits', 'Haleem'],
    recommendedStayHours: 24,
  },
  leh: {
    canonicalName: 'Leh',
    lat: 34.1526,
    lng: 77.5771,
    tagline: 'High-altitude Ladakh desert mountains & monasteries',
    placesToVisit: ['Pangong Lake', 'Shanti Stupa', 'Leh Palace', 'Khardung La'],
    localFood: ['Thukpa', 'Skyu', 'Butter Tea', 'Apricot Jam'],
    recommendedStayHours: 72,
  },
  pondicherry: {
    canonicalName: 'Pondicherry',
    lat: 11.9416,
    lng: 79.8083,
    tagline: 'French colonial boulevards meeting Bay of Bengal shores',
    placesToVisit: [
      'Promenade Beach',
      'White Town',
      'Auroville Matrimandir',
      'Paradise Beach',
    ],
    localFood: ['Croissants & Filter Coffee', 'Creole Seafood', 'Wood-fired Pizza'],
    recommendedStayHours: 24,
  },
  hampi: {
    canonicalName: 'Hampi',
    lat: 15.335,
    lng: 76.46,
    tagline: 'Surreal boulder-strewn Vijayanagara Empire ruins',
    placesToVisit: [
      'Virupaksha Temple',
      'Vittala Stone Chariot',
      'Matanga Hill Sunset',
      'Hippie Island',
    ],
    localFood: ['Banana Leaf Thali', 'Ragi Mudde', 'Mango Lassi'],
    recommendedStayHours: 36,
  },
  paris: {
    canonicalName: 'Paris',
    lat: 48.8566,
    lng: 2.3522,
    tagline: 'Art, riverside boulevards, and iconic patisseries',
    placesToVisit: ['Eiffel Tower', 'Louvre Museum', 'Montmartre', 'Seine River Cruise'],
    localFood: ['Croissants', 'Steak Frites', 'Macarons', 'Crepes'],
    recommendedStayHours: 48,
  },
  tokyo: {
    canonicalName: 'Tokyo',
    lat: 35.6762,
    lng: 139.6503,
    tagline: 'Neon skylines, ancient shrines & world-class ramen alleys',
    placesToVisit: [
      'Senso-ji Temple',
      'Shibuya Crossing',
      'Meiji Jingu',
      'Tsukiji Outer Market',
    ],
    localFood: ['Tonkotsu Ramen', 'Sushi', 'Matcha Desserts', 'Yakitori'],
    recommendedStayHours: 60,
  },
  singapore: {
    canonicalName: 'Singapore',
    lat: 1.3521,
    lng: 103.8198,
    tagline: 'Futuristic garden city with vibrant hawker centers',
    placesToVisit: ['Gardens by the Bay', 'Marina Bay Sands', 'Sentosa', 'Jewel Changi'],
    localFood: ['Hainanese Chicken Rice', 'Laksa', 'Chilli Crab', 'Kaya Toast'],
    recommendedStayHours: 48,
  },
  bangkok: {
    canonicalName: 'Bangkok',
    lat: 13.7563,
    lng: 100.5018,
    tagline: 'Ornate temples, floating markets & bustling night street food',
    placesToVisit: ['Grand Palace', 'Wat Arun', 'Chatuchak Market', 'Chao Phraya Ferry'],
    localFood: ['Pad Thai', 'Mango Sticky Rice', 'Tom Yum Goong', 'Boat Noodles'],
    recommendedStayHours: 48,
  },
};

export function findKnownPlace(query: string): PlaceSuggestion | null {
  const normalized = query.trim().toLowerCase();
  if (!normalized) return null;

  if (KNOWN_PLACES[normalized]) {
    return KNOWN_PLACES[normalized];
  }

  for (const [key, value] of Object.entries(KNOWN_PLACES)) {
    if (
      normalized.includes(key) ||
      key.includes(normalized) ||
      value.canonicalName.toLowerCase().includes(normalized)
    ) {
      return value;
    }
  }
  return null;
}

/**
 * Resolves coordinates & travel suggestions for a stop name.
 * Uses local curated gazetteer first, then attempts free OpenStreetMap Nominatim lookup
 * with a strict 3.5s timeout and graceful fallback so offline/rate-limited states never block.
 */
export async function resolvePlaceWithFallback(name: string): Promise<{
  lat: number | null;
  lng: number | null;
  suggestion: PlaceSuggestion | null;
}> {
  const known = findKnownPlace(name);
  if (known) {
    return { lat: known.lat, lng: known.lng, suggestion: known };
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3500);
    const url = `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(name)}`;
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
    clearTimeout(timer);
    if (res.ok) {
      const rows = (await res.json()) as Array<{ lat: string; lon: string }>;
      if (rows && rows.length > 0) {
        const lat = parseFloat(rows[0].lat);
        const lng = parseFloat(rows[0].lon);
        if (Number.isFinite(lat) && Number.isFinite(lng)) {
          return { lat, lng, suggestion: null };
        }
      }
    }
  } catch (err) {
    logNonFatalError('geocode.nominatimFallback', err);
  }

  return { lat: null, lng: null, suggestion: null };
}
