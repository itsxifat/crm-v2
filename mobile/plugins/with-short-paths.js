// Windows cuts file paths at 260 characters and the C++ build goes past that. CRM_CXX_DIR
// names a short folder for those files (D:\cxx); without it they stay inside the project.
const { withAppBuildGradle } = require('expo/config-plugins');

module.exports = (config) => withAppBuildGradle(config, (c) => {
  if (!c.modResults.contents.includes('CRM_CXX_DIR')) {
    c.modResults.contents = c.modResults.contents.replace(/^android \{\n/m, (m) => `${m}    if (System.getenv('CRM_CXX_DIR')) externalNativeBuild { cmake { buildStagingDirectory = file(System.getenv('CRM_CXX_DIR')) } }\n`);
    if (!c.modResults.contents.includes('CRM_CXX_DIR')) throw new Error('with-short-paths: build.gradle has changed');
  }
  return c;
});
