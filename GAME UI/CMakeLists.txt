cmake_minimum_required(VERSION 3.16)
project(gu_daemon CXX)

set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
if(NOT CMAKE_BUILD_TYPE)
  set(CMAKE_BUILD_TYPE Release)
endif()

add_executable(gu_daemon src/main.cpp)
# httplib.h 放 third_party/httplib.h，nlohmann 放 third_party/nlohmann/json.hpp
target_include_directories(gu_daemon PRIVATE third_party)
find_package(Threads REQUIRED)
target_link_libraries(gu_daemon PRIVATE Threads::Threads)
