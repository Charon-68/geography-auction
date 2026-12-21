import type { City, CityTier } from '../types/game';
import { getCountryIsoCode } from './countryCodes';

// [name, region, [Economy, Infrastructure, Beauty, QoL, Safety, Culture, Tech, Tourism, Influence, Climate]]
type RawCountryTuple = [
  string,
  string,
  [number, number, number, number, number, number, number, number, number, number]
];

const RAW_COUNTRIES: RawCountryTuple[] = [
  // Europe
  ['Switzerland', 'Europe', [49, 49, 49, 50, 49, 39, 46, 42, 40, 44]],
  ['Norway', 'Europe', [48, 46, 48, 49, 48, 37, 42, 38, 37, 40]],
  ['Denmark', 'Europe', [46, 48, 43, 49, 48, 41, 45, 39, 36, 40]],
  ['Sweden', 'Europe', [45, 47, 44, 48, 43, 41, 47, 38, 39, 39]],
  ['Finland', 'Europe', [44, 47, 42, 49, 48, 38, 46, 35, 35, 39]],
  ['Iceland', 'Europe', [42, 41, 49, 48, 50, 38, 38, 43, 28, 40]],
  ['Netherlands', 'Europe', [46, 48, 43, 47, 44, 43, 45, 42, 41, 38]],
  ['Germany', 'Europe', [47, 46, 42, 45, 44, 46, 46, 43, 47, 38]],
  ['Austria', 'Europe', [44, 47, 47, 48, 47, 46, 41, 44, 36, 42]],
  ['Luxembourg', 'Europe', [50, 47, 41, 47, 47, 35, 40, 31, 35, 39]],
  ['France', 'Europe', [45, 46, 48, 44, 38, 50, 44, 50, 48, 42]],
  ['United Kingdom', 'Europe', [46, 44, 43, 43, 40, 49, 47, 47, 49, 34]],
  ['Ireland', 'Europe', [46, 41, 43, 45, 45, 44, 44, 40, 35, 35]],
  ['Belgium', 'Europe', [43, 44, 42, 43, 40, 42, 40, 38, 39, 36]],
  ['Spain', 'Europe', [40, 45, 47, 44, 42, 48, 38, 49, 40, 46]],
  ['Portugal', 'Europe', [37, 41, 46, 43, 46, 44, 36, 45, 33, 46]],
  ['Italy', 'Europe', [42, 40, 50, 41, 39, 50, 38, 50, 43, 44]],
  ['Monaco', 'Europe', [49, 45, 44, 46, 48, 34, 34, 41, 30, 46]],
  ['Liechtenstein', 'Europe', [47, 43, 43, 46, 49, 31, 33, 29, 21, 42]],
  ['San Marino', 'Europe', [38, 36, 42, 42, 47, 36, 25, 33, 17, 41]],
  ['Andorra', 'Europe', [39, 35, 44, 42, 47, 32, 25, 37, 17, 43]],
  ['Vatican City', 'Europe', [32, 34, 49, 36, 47, 50, 18, 43, 42, 41]],
  ['Malta', 'Europe', [38, 35, 42, 39, 43, 40, 33, 39, 24, 45]],
  ['Greece', 'Europe', [33, 36, 47, 37, 39, 49, 31, 48, 33, 46]],
  ['Cyprus', 'Europe', [36, 35, 39, 39, 41, 38, 31, 39, 24, 44]],
  ['Slovenia', 'Europe', [39, 42, 46, 45, 47, 39, 37, 40, 26, 43]],
  ['Czechia', 'Europe', [39, 43, 44, 42, 45, 44, 38, 43, 32, 38]],
  ['Estonia', 'Europe', [39, 42, 40, 42, 45, 38, 46, 35, 29, 36]],
  ['Poland', 'Europe', [38, 40, 41, 39, 42, 42, 38, 38, 36, 36]],
  ['Croatia', 'Europe', [34, 37, 46, 39, 44, 41, 30, 44, 25, 44]],
  ['Slovakia', 'Europe', [35, 38, 39, 38, 43, 37, 32, 33, 24, 37]],
  ['Hungary', 'Europe', [35, 40, 42, 37, 41, 42, 34, 40, 29, 38]],
  ['Lithuania', 'Europe', [36, 39, 38, 39, 43, 37, 37, 32, 26, 36]],
  ['Latvia', 'Europe', [34, 37, 39, 37, 41, 38, 34, 33, 24, 35]],
  ['Romania', 'Europe', [33, 33, 39, 35, 39, 39, 36, 34, 28, 37]],
  ['Bulgaria', 'Europe', [31, 33, 38, 34, 39, 39, 33, 35, 24, 38]],
  ['Serbia', 'Europe', [29, 32, 35, 33, 37, 38, 32, 33, 26, 37]],
  ['Montenegro', 'Europe', [27, 27, 45, 35, 41, 37, 20, 39, 17, 42]],
  ['Albania', 'Europe', [26, 26, 40, 32, 37, 36, 22, 36, 19, 42]],
  ['North Macedonia', 'Europe', [25, 27, 37, 31, 37, 35, 22, 30, 18, 38]],
  ['Bosnia and Herzegovina', 'Europe', [24, 26, 40, 31, 35, 39, 21, 33, 19, 37]],
  ['Moldova', 'Europe', [22, 25, 30, 27, 34, 32, 23, 23, 17, 35]],
  ['Ukraine', 'Europe', [24, 31, 39, 24, 15, 43, 33, 25, 36, 35]],
  ['Belarus', 'Europe', [26, 33, 32, 28, 29, 32, 30, 22, 22, 33]],
  ['Russia', 'Europe', [36, 36, 42, 30, 23, 46, 35, 34, 46, 28]],
  ['Kosovo', 'Europe', [23, 25, 32, 29, 34, 33, 20, 24, 17, 36]],

  // Asia
  ['Japan', 'Asia', [47, 50, 48, 46, 49, 49, 49, 48, 47, 39]],
  ['Singapore', 'Asia', [49, 50, 43, 47, 50, 39, 48, 45, 45, 36]],
  ['South Korea', 'Asia', [45, 48, 41, 43, 46, 45, 49, 43, 43, 36]],
  ['Taiwan', 'Asia', [43, 45, 40, 43, 46, 42, 48, 39, 35, 38]],
  ['China', 'Asia', [46, 46, 44, 37, 40, 49, 48, 44, 49, 32]],
  ['United Arab Emirates', 'Asia', [47, 48, 40, 44, 48, 34, 43, 47, 43, 23]],
  ['Qatar', 'Asia', [48, 46, 37, 43, 48, 32, 39, 38, 39, 22]],
  ['Israel', 'Asia', [42, 40, 40, 39, 25, 46, 49, 40, 40, 39]],
  ['Saudi Arabia', 'Asia', [43, 41, 35, 37, 43, 38, 37, 35, 42, 22]],
  ['Bahrain', 'Asia', [39, 38, 32, 37, 41, 33, 32, 32, 25, 24]],
  ['Kuwait', 'Asia', [43, 38, 29, 37, 42, 31, 29, 26, 28, 19]],
  ['Oman', 'Asia', [38, 38, 43, 40, 47, 38, 28, 37, 27, 30]],
  ['Brunei', 'Asia', [39, 36, 36, 38, 45, 31, 24, 24, 19, 34]],
  ['Malaysia', 'Asia', [37, 39, 39, 37, 39, 40, 35, 42, 32, 35]],
  ['Thailand', 'Asia', [35, 36, 44, 36, 38, 45, 30, 49, 33, 36]],
  ['Vietnam', 'Asia', [32, 31, 43, 33, 39, 44, 30, 43, 28, 35]],
  ['Indonesia', 'Asia', [35, 30, 44, 31, 36, 45, 29, 44, 34, 35]],
  ['India', 'Asia', [39, 32, 42, 29, 32, 49, 40, 42, 43, 28]],
  ['Turkey', 'Asia', [34, 38, 46, 35, 34, 48, 32, 47, 39, 40]],
  ['Georgia', 'Asia', [28, 31, 44, 34, 39, 42, 27, 39, 24, 40]],
  ['Armenia', 'Asia', [26, 29, 41, 32, 37, 42, 26, 34, 21, 37]],
  ['Azerbaijan', 'Asia', [32, 33, 37, 31, 36, 36, 25, 32, 25, 34]],
  ['Kazakhstan', 'Asia', [33, 33, 38, 32, 37, 33, 28, 31, 26, 28]],
  ['Uzbekistan', 'Asia', [25, 28, 42, 28, 38, 44, 20, 37, 22, 32]],
  ['Kyrgyzstan', 'Asia', [21, 22, 42, 26, 34, 32, 16, 32, 15, 34]],
  ['Tajikistan', 'Asia', [18, 20, 39, 23, 31, 31, 12, 26, 13, 32]],
  ['Turkmenistan', 'Asia', [24, 24, 29, 21, 28, 27, 11, 16, 15, 26]],
  ['Mongolia', 'Asia', [22, 22, 41, 24, 35, 35, 17, 31, 18, 24]],
  ['Philippines', 'Asia', [31, 26, 41, 29, 28, 38, 27, 40, 27, 33]],
  ['Sri Lanka', 'Asia', [24, 27, 43, 31, 35, 41, 20, 39, 21, 39]],
  ['Maldives', 'Asia', [31, 27, 46, 32, 39, 29, 17, 44, 18, 41]],
  ['Bhutan', 'Asia', [23, 23, 45, 34, 46, 42, 15, 35, 16, 45]],
  ['Nepal', 'Asia', [19, 19, 46, 26, 34, 43, 15, 41, 19, 39]],
  ['Jordan', 'Asia', [26, 28, 42, 29, 36, 42, 22, 40, 25, 34]],
  ['Cambodia', 'Asia', [23, 22, 40, 26, 32, 42, 16, 39, 19, 33]],
  ['Laos', 'Asia', [19, 20, 41, 26, 35, 38, 12, 34, 15, 36]],
  ['Bangladesh', 'Asia', [26, 21, 27, 21, 28, 35, 20, 22, 23, 24]],
  ['Pakistan', 'Asia', [23, 22, 39, 22, 19, 40, 20, 26, 27, 27]],
  ['Iran', 'Asia', [24, 29, 42, 25, 25, 46, 24, 30, 33, 30]],
  ['Iraq', 'Asia', [22, 19, 28, 19, 15, 42, 14, 19, 24, 22]],
  ['Lebanon', 'Asia', [18, 19, 38, 21, 15, 42, 21, 30, 23, 39]],
  ['Myanmar', 'Asia', [18, 18, 40, 19, 14, 41, 12, 28, 19, 32]],
  ['Timor-Leste', 'Asia', [17, 16, 34, 23, 30, 27, 10, 22, 12, 36]],
  ['Palestine', 'Asia', [15, 16, 34, 17, 11, 43, 18, 23, 26, 36]],
  ['Syria', 'Asia', [12, 14, 33, 14, 10, 43, 10, 15, 19, 32]],
  ['Yemen', 'Asia', [10, 11, 35, 11, 8, 38, 7, 14, 13, 29]],
  ['Afghanistan', 'Asia', [10, 11, 31, 11, 7, 36, 7, 12, 18, 28]],
  ['North Korea', 'Asia', [11, 17, 26, 10, 20, 26, 10, 10, 19, 29]],

  // North America & Caribbean
  ['United States', 'North America', [50, 42, 46, 42, 36, 47, 50, 49, 50, 38]],
  ['Canada', 'North America', [45, 42, 47, 46, 45, 41, 44, 43, 42, 34]],
  ['Mexico', 'North America', [36, 33, 45, 32, 23, 48, 32, 46, 37, 41]],
  ['Costa Rica', 'North America', [33, 31, 44, 38, 37, 34, 28, 43, 25, 45]],
  ['Panama', 'North America', [36, 34, 37, 34, 35, 33, 28, 37, 30, 36]],
  ['Bahamas', 'North America', [36, 31, 41, 35, 32, 32, 22, 43, 20, 42]],
  ['Barbados', 'North America', [32, 32, 39, 37, 39, 35, 22, 39, 19, 42]],
  ['Dominican Republic', 'North America', [30, 29, 40, 30, 29, 38, 22, 42, 22, 39]],
  ['Jamaica', 'North America', [26, 25, 37, 28, 23, 42, 20, 38, 24, 40]],
  ['Cuba', 'North America', [18, 22, 42, 26, 35, 45, 16, 36, 25, 40]],
  ['Trinidad and Tobago', 'North America', [31, 29, 33, 31, 24, 36, 21, 31, 19, 38]],
  ['Antigua and Barbuda', 'North America', [28, 26, 40, 33, 36, 30, 16, 38, 13, 42]],
  ['Saint Lucia', 'North America', [26, 25, 43, 33, 35, 31, 15, 39, 14, 42]],
  ['Saint Kitts and Nevis', 'North America', [28, 26, 40, 34, 36, 29, 16, 36, 13, 42]],
  ['Grenada', 'North America', [25, 24, 40, 32, 37, 30, 14, 35, 13, 42]],
  ['Dominica', 'North America', [23, 22, 43, 31, 37, 29, 13, 34, 12, 42]],
  ['Saint Vincent and the Grenadines', 'North America', [23, 22, 40, 30, 34, 28, 13, 33, 12, 41]],
  ['Belize', 'North America', [24, 22, 38, 28, 26, 32, 15, 36, 14, 38]],
  ['Guatemala', 'North America', [24, 23, 41, 26, 23, 39, 17, 35, 19, 41]],
  ['El Salvador', 'North America', [24, 25, 32, 28, 34, 31, 21, 30, 18, 39]],
  ['Honduras', 'North America', [22, 21, 33, 24, 19, 29, 15, 26, 15, 38]],
  ['Nicaragua', 'North America', [20, 22, 35, 24, 25, 31, 14, 28, 15, 37]],
  ['Haiti', 'North America', [12, 12, 27, 14, 8, 34, 9, 15, 14, 33]],

  // South America
  ['Uruguay', 'South America', [36, 36, 39, 41, 42, 38, 33, 36, 25, 42]],
  ['Chile', 'South America', [38, 39, 46, 38, 37, 39, 35, 41, 32, 42]],
  ['Argentina', 'South America', [29, 34, 46, 34, 32, 46, 32, 43, 36, 41]],
  ['Brazil', 'South America', [37, 32, 45, 32, 24, 46, 35, 43, 41, 39]],
  ['Colombia', 'South America', [31, 30, 42, 31, 25, 41, 28, 40, 29, 42]],
  ['Peru', 'South America', [30, 27, 45, 29, 27, 47, 23, 43, 27, 40]],
  ['Ecuador', 'South America', [26, 27, 44, 30, 24, 39, 19, 38, 20, 43]],
  ['Bolivia', 'South America', [22, 21, 43, 25, 29, 40, 14, 35, 18, 37]],
  ['Paraguay', 'South America', [25, 23, 31, 28, 31, 30, 17, 25, 17, 35]],
  ['Guyana', 'South America', [33, 22, 36, 26, 27, 29, 16, 27, 16, 35]],
  ['Suriname', 'South America', [22, 22, 37, 26, 32, 33, 14, 27, 13, 34]],
  ['Venezuela', 'South America', [16, 18, 40, 16, 11, 34, 14, 20, 21, 39]],

  // Oceania
  ['Australia', 'Oceania', [46, 43, 47, 47, 45, 41, 43, 45, 43, 44]],
  ['New Zealand', 'Oceania', [42, 40, 49, 47, 47, 40, 38, 44, 34, 44]],
  ['Fiji', 'Oceania', [26, 25, 43, 31, 35, 34, 17, 40, 18, 42]],
  ['Palau', 'Oceania', [26, 24, 45, 33, 42, 29, 14, 37, 12, 42]],
  ['Samoa', 'Oceania', [22, 21, 40, 30, 38, 34, 13, 33, 12, 41]],
  ['Vanuatu', 'Oceania', [21, 20, 41, 29, 38, 32, 12, 35, 12, 42]],
  ['Tonga', 'Oceania', [20, 20, 38, 29, 38, 31, 12, 29, 11, 41]],
  ['Micronesia', 'Oceania', [18, 17, 36, 25, 36, 27, 10, 25, 10, 39]],
  ['Marshall Islands', 'Oceania', [18, 17, 33, 24, 36, 25, 10, 21, 10, 35]],
  ['Kiribati', 'Oceania', [16, 15, 32, 22, 35, 24, 9, 20, 9, 34]],
  ['Tuvalu', 'Oceania', [16, 14, 31, 22, 37, 23, 8, 17, 9, 33]],
  ['Nauru', 'Oceania', [17, 15, 22, 20, 31, 19, 8, 13, 8, 30]],
  ['Solomon Islands', 'Oceania', [17, 16, 36, 23, 29, 28, 10, 25, 11, 36]],
  ['Papua New Guinea', 'Oceania', [20, 17, 38, 19, 15, 35, 12, 24, 16, 34]],

  // Africa
  ['Mauritius', 'Africa', [34, 33, 42, 36, 42, 36, 27, 42, 22, 43]],
  ['Seychelles', 'Africa', [33, 30, 46, 36, 42, 31, 19, 43, 17, 43]],
  ['South Africa', 'Africa', [34, 33, 45, 31, 22, 42, 32, 42, 34, 43]],
  ['Morocco', 'Africa', [28, 31, 43, 30, 36, 44, 24, 43, 28, 40]],
  ['Botswana', 'Africa', [32, 28, 41, 32, 38, 30, 21, 37, 20, 36]],
  ['Namibia', 'Africa', [29, 29, 45, 32, 37, 31, 19, 38, 18, 38]],
  ['Rwanda', 'Africa', [27, 30, 40, 33, 42, 31, 27, 33, 23, 42]],
  ['Cabo Verde', 'Africa', [25, 25, 39, 31, 38, 34, 16, 34, 15, 41]],
  ['Egypt', 'Africa', [28, 29, 42, 25, 29, 50, 24, 45, 36, 31]],
  ['Tunisia', 'Africa', [25, 27, 38, 28, 32, 41, 21, 36, 22, 41]],
  ['Kenya', 'Africa', [28, 26, 42, 27, 27, 36, 29, 41, 30, 40]],
  ['Tanzania', 'Africa', [24, 22, 44, 25, 32, 36, 17, 41, 22, 38]],
  ['Senegal', 'Africa', [25, 24, 35, 27, 34, 38, 21, 33, 23, 36]],
  ['Ghana', 'Africa', [26, 23, 32, 26, 33, 37, 23, 31, 23, 32]],
  ['Nigeria', 'Africa', [31, 20, 28, 20, 17, 41, 29, 27, 34, 26]],
  ['Algeria', 'Africa', [28, 28, 38, 26, 29, 38, 19, 27, 25, 36]],
  ['Ethiopia', 'Africa', [23, 23, 41, 23, 24, 43, 18, 33, 28, 39]],
  ['Ivory Coast', 'Africa', [28, 25, 31, 24, 27, 33, 20, 27, 22, 32]],
  ['São Tomé and Príncipe', 'Africa', [20, 18, 41, 26, 37, 28, 10, 30, 11, 39]],
  ['Gabon', 'Africa', [27, 22, 35, 25, 29, 27, 15, 26, 16, 32]],
  ['Zambia', 'Africa', [23, 21, 38, 24, 33, 29, 15, 34, 17, 36]],
  ['Angola', 'Africa', [26, 20, 32, 20, 24, 29, 14, 22, 21, 32]],
  ['Uganda', 'Africa', [22, 20, 38, 23, 28, 31, 17, 32, 18, 39]],
  ['Zimbabwe', 'Africa', [19, 19, 39, 21, 26, 31, 14, 32, 16, 39]],
  ['Madagascar', 'Africa', [16, 15, 43, 19, 24, 34, 11, 35, 15, 38]],
  ['Malawi', 'Africa', [17, 16, 34, 21, 32, 27, 11, 26, 12, 38]],
  ['Gambia', 'Africa', [18, 17, 31, 22, 32, 28, 11, 29, 12, 34]],
  ['Mozambique', 'Africa', [20, 18, 36, 20, 24, 30, 12, 30, 16, 35]],
  ['Cameroon', 'Africa', [22, 19, 33, 21, 23, 31, 15, 25, 17, 32]],
  ['Benin', 'Africa', [21, 20, 28, 22, 30, 31, 14, 24, 13, 31]],
  ['Togo', 'Africa', [19, 19, 28, 21, 29, 28, 13, 23, 12, 31]],
  ['Lesotho', 'Africa', [18, 17, 36, 21, 26, 27, 10, 26, 11, 37]],
  ['Eswatini', 'Africa', [20, 19, 35, 22, 28, 27, 11, 26, 11, 38]],
  ['Djibouti', 'Africa', [22, 23, 30, 21, 28, 25, 12, 24, 16, 21]],
  ['Comoros', 'Africa', [16, 15, 37, 21, 31, 28, 9, 26, 10, 37]],
  ['Equatorial Guinea', 'Africa', [25, 21, 30, 21, 26, 24, 11, 20, 13, 31]],
  ['Republic of the Congo', 'Africa', [21, 18, 31, 20, 24, 26, 11, 21, 14, 30]],
  ['Sierra Leone', 'Africa', [16, 15, 34, 18, 26, 29, 10, 24, 12, 32]],
  ['Liberia', 'Africa', [16, 14, 30, 18, 25, 27, 9, 20, 12, 30]],
  ['Guinea', 'Africa', [17, 15, 31, 18, 23, 28, 10, 20, 12, 31]],
  ['Guinea-Bissau', 'Africa', [15, 13, 29, 17, 23, 25, 8, 19, 9, 31]],
  ['Mauritania', 'Africa', [17, 16, 29, 18, 25, 28, 9, 19, 12, 24]],
  ['Libya', 'Africa', [20, 18, 32, 18, 14, 34, 11, 16, 19, 31]],
  ['Democratic Republic of the Congo', 'Africa', [18, 14, 34, 15, 12, 35, 12, 20, 21, 29]],
  ['Eritrea', 'Africa', [13, 15, 35, 16, 23, 32, 7, 18, 12, 33]],
  ['Mali', 'Africa', [16, 15, 32, 16, 14, 39, 9, 20, 15, 24]],
  ['Burkina Faso', 'Africa', [15, 14, 26, 16, 12, 30, 9, 16, 12, 25]],
  ['Niger', 'Africa', [14, 13, 28, 14, 13, 29, 7, 15, 12, 22]],
  ['Chad', 'Africa', [14, 12, 27, 13, 12, 25, 7, 14, 12, 22]],
  ['Burundi', 'Africa', [13, 13, 31, 15, 19, 24, 8, 17, 10, 34]],
  ['Sudan', 'Africa', [14, 14, 29, 13, 8, 33, 9, 14, 16, 23]],
  ['Somalia', 'Africa', [12, 11, 29, 12, 8, 28, 8, 13, 13, 28]],
  ['South Sudan', 'Africa', [11, 10, 25, 11, 8, 22, 6, 11, 11, 25]],
  ['Central African Republic', 'Africa', [10, 9, 26, 11, 8, 22, 5, 11, 9, 28]],
];

function buildCountryDatabase(): City[] {
  const seen = new Set<string>();
  const uniqueRaw: { tuple: RawCountryTuple; total: number }[] = [];

  for (const tuple of RAW_COUNTRIES) {
    const key = tuple[0].toLowerCase().trim();
    if (seen.has(key)) continue;
    seen.add(key);
    const scores = tuple[2].map((s) =>
      Math.max(1, Math.min(50, Math.round(s)))
    ) as [number, number, number, number, number, number, number, number, number, number];
    const total = scores.reduce((a, b) => a + b, 0);
    uniqueRaw.push({ tuple: [tuple[0], tuple[1], scores], total });
  }

  const sortedTotals = uniqueRaw.map((u) => u.total).sort((a, b) => a - b);
  const lowCutoff = sortedTotals[Math.floor(sortedTotals.length * 0.3)] ?? 260;
  const highCutoff = sortedTotals[Math.floor(sortedTotals.length * 0.75)] ?? 350;

  return uniqueRaw.map((entry, idx) => {
    const [name, region, scores] = entry.tuple;
    let tier: CityTier = 'medium';
    if (entry.total >= highCutoff) tier = 'high';
    else if (entry.total <= lowCutoff) tier = 'low';
    const slug = name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');

    return {
      id: `country-${slug}-${idx}`,
      name,
      country: name,
      region,
      tier,
      scores,
      total: entry.total,
      isoCode: getCountryIsoCode(name),
      kind: 'country',
    };
  });
}

export const COUNTRIES: City[] = buildCountryDatabase();

export const COUNTRY_STATS = {
  total: COUNTRIES.length,
  high: COUNTRIES.filter((c) => c.tier === 'high').length,
  medium: COUNTRIES.filter((c) => c.tier === 'medium').length,
  low: COUNTRIES.filter((c) => c.tier === 'low').length,
  regions: Array.from(new Set(COUNTRIES.map((c) => c.region))),
};
