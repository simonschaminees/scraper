# Use official Microsoft Playwright image which includes Node.js and all browser system dependencies
FROM mcr.microsoft.com/playwright:v1.39.0-jammy

# Set working directory inside container
WORKDIR /app

# Copy package lists first for better caching
COPY package*.json ./

# Install project dependencies
RUN npm ci

# Copy the rest of the application files
COPY . .

# Expose port 3000
EXPOSE 3000

# Set production environment flags
ENV PORT=3000
ENV NODE_ENV=production

# Start the Express server
CMD ["npm", "start"]
