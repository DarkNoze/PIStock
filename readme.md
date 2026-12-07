 # PIStock

PIStock is a React Native application. This README covers the basic steps to install dependencies and run the app locally.

## Prerequisites

- Node.js and npm
- The Android development environment (Android Studio and an emulator or device) for Android builds
- macOS with Xcode for iOS builds

## Getting started

Install the project dependencies from the repository directory:

```sh
npm install
```

Start the Metro development server:

```sh
npx react-native start
```

In a separate terminal, launch the app:

```sh
# Android
npx react-native run-android

# iOS (macOS only)
npx react-native run-ios
```

## Development

Keep the Metro server running while developing. After changing native dependencies, follow the React Native setup instructions for your platform and rebuild the app.

## Tests

If the project has a test script configured in `package.json`, run it with:

```sh
npm test
```

## Further reading

- [React Native documentation](https://reactnative.dev/docs/getting-started)
