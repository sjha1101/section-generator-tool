# 1. Install deps if not already done
npm install

npm install inquirer

# 2. Link globally
npm link

npm i postcss postcss-selector-parser

# 3. Run the CLI — pass the FULL path to your HTML file
node cli.js list --file "D:\material\learning\React Js\Tasks\Tailwind pratice\Task\index.html"
# OR navigate to the folder that has index.html first
cd "D:\material\learning\React Js\Tasks\Tailwind pratice\Task"
node "D:\material\learning\React Js\Tasks\Tailwind pratice\Task\automation\section-copy\cli.js" list --file index.html

# OR after npm link works, from anywhere:
section-gen list --file index.html

node cli.js add section --file "D:\material\learning\React Js\Tasks\Tailwind pratice\Task\tailwindcss\ATZ\index.html" --clone lodgesSection --name "Special Offers"

node cli.js add section --file index.html --clone lodgesSection --name "Lodges Copy"

node cli.js add section --file index.html --clone lodgesSection --name "Lodges Copy" 
--placement before --target gallery-section --html-out lodges-copy.html --html-mode new 
--css-out lodges-copy.css --css-mode new