import importlib.util
from pathlib import Path
import unittest

spec = importlib.util.spec_from_file_location('geocode', Path(__file__).resolve().parents[1] / 'scripts/geocode_clubs.py')
geo = importlib.util.module_from_spec(spec)
spec.loader.exec_module(geo)


class GeocodeTests(unittest.TestCase):
    def test_match_city_and_department_and_reject_ambiguity(self):
        clubs = [{'city':'Orléans', 'department':'45'}, {'city':'Orléans', 'department':'18'}, {'city':'Inconnue', 'department':'45'}]
        communes = [{'nom':'Orleans', 'code':'45234', 'codeDepartement':'45', 'centre':{'coordinates':[1.9,47.9]}}]
        result = geo.build(clubs, communes)
        self.assertEqual(list(result), ['45|orleans'])
        self.assertEqual(result['45|orleans']['latitude'],47.9)
        self.assertEqual(geo.build(clubs, communes + communes), {})

    def test_invalid_coordinates_are_not_located(self):
        club = {'city':'Viglain', 'department':'45'}
        for coords in ([None,48], [True,48], [2,91], [float('nan'),48], [], [2,'48']):
            commune = {'nom':'Viglain', 'code':'45336', 'codeDepartement':'45', 'centre':{'coordinates':coords}}
            self.assertEqual(geo.build([club],[commune]), {})


if __name__ == '__main__':
    unittest.main()
