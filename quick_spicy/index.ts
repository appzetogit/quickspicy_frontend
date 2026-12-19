import 'react-native-get-random-values';
import 'react-native-gesture-handler';
import { registerRootComponent } from 'expo';
import { main } from './src/main';

// Logging every request costs time on the phone and nobody reads it there.
if (!__DEV__) console.log = () => {};

registerRootComponent(main());
