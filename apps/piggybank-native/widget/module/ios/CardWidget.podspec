Pod::Spec.new do |s|
  s.name = 'CardWidget'
  s.version = '1.0.0'
  s.summary = 'Hands the home screen widget its snapshot'
  s.homepage = 'https://piggybank.cards'
  s.license = 'UNLICENSED'
  s.author = 'PiggyBank'
  s.platforms = { :ios => '15.1' }
  s.source = { :git => '' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.source_files = '**/*.swift'
end
