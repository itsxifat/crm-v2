// Android's own dialogs (date and time) follow the app's colours instead of the system teal.
const { AndroidConfig, withAndroidColors, withAndroidColorsNight, withAndroidStyles } = require('expo/config-plugins');

const set = (value) => (c) => { c.modResults = AndroidConfig.Colors.assignColorValue(c.modResults, { name: 'app_accent', value }); return c; };

module.exports = (config, { light, dark }) => {
  config = withAndroidColors(config, set(light));
  config = withAndroidColorsNight(config, set(dark));
  return withAndroidStyles(config, (c) => {
    c.modResults = AndroidConfig.Styles.assignStylesValue(c.modResults, { add: true, parent: AndroidConfig.Styles.getAppThemeGroup(), name: 'colorAccent', value: '@color/app_accent' });
    return c;
  });
};
