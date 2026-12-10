/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./index.html', './app.js'],
  theme: {
    extend: {
      colors: {
        parchment: '#FAF5EA',
        sand: '#F2EAD9',
        sandDeep: '#E8DEC8',
        ivory: '#FFFDF8',
        espresso: '#261E16',
        umber: '#6B5E50',
        ochre: '#DFA436',
        ochreDark: '#C58A21',
        ochreSoft: '#F4E3BD',
        sage: '#2B7A4B',
        sageSoft: '#E3F0E6',
        crimson: '#D63B47',
        plum: '#7348C9',
        plumSoft: '#EFE7FA',
        slateBlue: '#2D6DA3'
      },
      fontFamily: {
        serif: ['Fraunces', 'Georgia', 'serif'],
        sans: ['Plus Jakarta Sans', 'sans-serif'],
        mono: ['JetBrains Mono', 'monospace']
      }
    }
  },
  plugins: []
};
