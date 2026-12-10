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
        ochreText: '#7C510B',
        ochreSoft: '#F4E3BD',
        sage: '#22643D',
        sageText: '#22643D',
        sageSoft: '#E3F0E6',
        crimson: '#A41C28',
        crimsonText: '#A41C28',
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
