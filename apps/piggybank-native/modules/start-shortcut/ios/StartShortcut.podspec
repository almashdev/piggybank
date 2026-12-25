Pod::Spec.new do |s|
  s.name = 'StartShortcut'
  s.version = '1.0.0'
  s.summary = 'The icon shortcut that started the app'
  s.author = 'PiggyBank'
  s.homepage = 'https://piggybank.cards'
  s.license = 'UNLICENSED'
  s.platforms = { :ios => '16.4' }
  s.source = { :git => '' }
  s.static_framework = true
  s.swift_version = '5.9'
  s.dependency 'ExpoModulesCore'
  s.source_files = '**/*.swift'
end
